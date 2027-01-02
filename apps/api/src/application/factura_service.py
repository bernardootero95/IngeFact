import logging
import uuid
from datetime import date as date_cls
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from src.application.credito_facturas import CreditoFacturas
from src.application.envio_exclusivo import envio_exclusivo
from src.application.firma_digital import obtener_firma_cacheada
from src.application.estado_legal import aplicar_estado_legal
from src.application.resolucion_dian_service import ResolucionDianService
from src.application.habilitacion_dian_service import HabilitacionDianService
from src.application.inventario_documentos import InventarioDocumentos
from src.application.suscripcion_service import (
    producto_de_factura,
    revisar_alerta_cuota_por_empresa,
    verificar_cupo_disponible,
)
from src.core.alegra_client import AlegraApiError, AlegraClient, AlegraTransientError
from src.core.alegra_reintentos import consultar_documento_recien_creado
from src.core.alegra_errors import map_alegra_error
from src.core.calculo_linea import base_gravable_iva, calcular_linea
from src.core.tiempo import fecha_documento_colombia, hoy_colombia
from src.application.correo_documento import (
    construir_adjuntos,
    ejecutar_envio_reportando_errores,
    limitar_reenvio_por_correo,
    resolver_destinatario,
)
from src.core.email_client import EmailClient
from src.core.email_templates import plantilla_factura_cliente
from src.core.factura_pdf import generar_representacion_pdf
from src.core.nit import dv_para_customer_alegra
from src.domain.factura import FORMA_PAGO_CREDITO, ActualizarFacturaRequest, CrearFacturaRequest, LineaFacturaRequest
from src.infrastructure.db.models import Cliente, Empresa, Factura, FacturaLinea, Producto

logger = logging.getLogger(__name__)


def _formatear_cop(valor: float) -> str:
    return f"${valor:,.0f}".replace(",", ".")


def _tarifa_a_string(tarifa: float) -> str:
    """taxPercentage de Alegra va como string (hallazgo Sprint 0). Si la
    tarifa no coincide con un valor DIAN valido, se envia igual -- Alegra la
    rechaza y el error se mapea, no se bloquea aqui para no duplicar la
    validacion que ya vive en el catalogo de Impuestos (Sprint 7)."""
    entero = int(round(tarifa))
    return str(entero) if float(entero) == tarifa else str(tarifa)


def _construir_customer_alegra(cliente: Cliente) -> dict:
    customer = {
        "name": cliente.nombre,
        "identificationType": cliente.tipo_identificacion,
        "identificationNumber": cliente.numero_identificacion,
    }
    # Consumidor final no tiene.
    if cliente.correo_electronico:
        customer["email"] = cliente.correo_electronico
    dv = cliente.digito_verificacion or dv_para_customer_alegra(
        cliente.tipo_identificacion, cliente.numero_identificacion
    )
    if dv:
        customer["dv"] = dv
    return customer


def _construir_pago(forma_pago: str, metodo_pago: str, monto: float, fecha_vencimiento: date_cls | None) -> dict:
    """Alegra exige payments[].paymentDueDate cuando paymentForm es credito
    ("2") -- la validacion de que venga presente ya vive en
    EnviarFacturaRequest, aqui solo se traduce al nombre de campo real."""
    pago = {"paymentForm": forma_pago, "paymentMethod": metodo_pago, "amount": monto}
    if forma_pago == FORMA_PAGO_CREDITO and fecha_vencimiento:
        pago["paymentDueDate"] = fecha_vencimiento.isoformat()
    return pago


class FacturaService:
    """CRUD de Facturas + envio a Alegra. Scoping por empresa_id siempre sale
    del JWT (tenant.empresa_id), nunca de un campo que mande el cliente."""

    def __init__(self, db: Session, alegra_client: AlegraClient | None = None):
        self.db = db
        self._alegra_client = alegra_client or AlegraClient()

    def listar(
        self, empresa_id: uuid.UUID, estado: str | None = None, cliente_id: uuid.UUID | None = None
    ) -> list[Factura]:
        query = (
            select(Factura)
            .where(Factura.empresa_id == empresa_id, Factura.eliminado.is_(None))
            .options(selectinload(Factura.cliente))
            .order_by(Factura.creado.desc())
        )
        if estado:
            query = query.where(Factura.estado == estado)
        if cliente_id:
            query = query.where(Factura.cliente_id == cliente_id)
        return list(self.db.execute(query).scalars().all())

    def obtener(self, empresa_id: uuid.UUID, factura_id: uuid.UUID) -> Factura:
        factura = self.db.execute(
            select(Factura)
            .where(Factura.id == factura_id, Factura.empresa_id == empresa_id, Factura.eliminado.is_(None))
            .options(selectinload(Factura.cliente), selectinload(Factura.lineas), selectinload(Factura.cotizacion))
        ).scalar_one_or_none()
        if factura is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Factura no encontrada.")
        return factura

    def obtener_url_xml(
        self, empresa_id: uuid.UUID, factura_id: uuid.UUID, recien_emitida: bool = False
    ) -> str:
        """La URL de S3 es temporal (expira en 1h, ver docs/alegra-investigacion.md)
        -- nunca se persiste, se vuelve a pedir a Alegra cada vez.

        `recien_emitida`: la factura se acaba de crear en Alegra en este mismo
        request (correo automatico tras enviar) -- reintenta si Alegra todavia
        responde 403/404, ver core/alegra_reintentos.py."""
        factura = self.obtener(empresa_id, factura_id)
        if not factura.alegra_invoice_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "Esta factura todavía no fue enviada a la DIAN.")

        def consultar() -> dict:
            return self._alegra_client.get_invoice(factura.alegra_invoice_id)

        try:
            respuesta = consultar_documento_recien_creado(consultar) if recien_emitida else consultar()
        except AlegraApiError as exc:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, map_alegra_error(exc.status_code, exc.body))

        url = (respuesta.get("files") or {}).get("xml")
        if not url:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "El XML de este documento todavía no está disponible. Intenta de nuevo en unos minutos.")
        return url

    def obtener_firma_digital(
        self, empresa_id: uuid.UUID, factura_id: uuid.UUID, xml_bytes: bytes | None = None
    ) -> str:
        """Cacheada en la factura, ver application/firma_digital.py.
        `xml_bytes`: el XML ya descargado (correo), para no bajarlo dos veces."""
        factura = self.obtener(empresa_id, factura_id)
        return obtener_firma_cacheada(
            self.db,
            factura,
            lambda: self._alegra_client.fetch_raw(self.obtener_url_xml(empresa_id, factura_id)),
            xml_bytes,
        )

    def generar_pdf_representacion(self, empresa_id: uuid.UUID, factura_id: uuid.UUID) -> bytes:
        """PDF real de la representacion grafica (mismo generador que arma
        el adjunto del correo, ver _enviar_correo_factura) -- solo tiene
        sentido para una factura ya aceptada (CUFE/QR/firma real); un
        borrador se sigue viendo con la vista previa de React."""
        factura = self.obtener(empresa_id, factura_id)
        if not factura.cufe:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Solo se puede generar el PDF de una factura ya aceptada por la DIAN."
            )
        firma_digital = self.obtener_firma_digital(empresa_id, factura_id)
        return generar_representacion_pdf(self.db, factura, firma_digital)

    def enviar_por_correo(
        self, empresa_id: uuid.UUID, factura_id: uuid.UUID, destinatario: str | None = None
    ) -> None:
        """Reenvio manual (boton "Reenviar por correo") -- a diferencia del
        envio automatico de notificar_factura_aceptada, aqui un problema real
        (factura sin aceptar, sin correo, o un fallo real de Resend/Alegra)
        debe reportarse al usuario en vez de fallar en silencio.
        `destinatario` es el correo que pidio el usuario; sin el, va al
        correo del cliente de la factura."""
        factura = self.obtener(empresa_id, factura_id)
        if factura.estado != "aceptada":
            raise HTTPException(status.HTTP_409_CONFLICT, "Solo se puede enviar por correo una factura aceptada.")
        limitar_reenvio_por_correo(empresa_id, factura.id)
        correo = resolver_destinatario(
            destinatario, factura.cliente.correo_electronico if factura.cliente else None, "El cliente de esta factura"
        )
        ejecutar_envio_reportando_errores(
            lambda: _enviar_correo_factura(self.db, factura, self._alegra_client, EmailClient(), correo),
            "No se pudo preparar el correo de la factura.",
        )

    def _obtener_editable(self, empresa_id: uuid.UUID, factura_id: uuid.UUID) -> Factura:
        """Editable/reenviable en 'borrador' y tambien en 'rechazada' -- una
        factura rechazada por la DIAN no es un estado terminal: el usuario
        debe poder corregir cliente/lineas y volver a enviar (con un
        consecutivo nuevo, ver enviar()). 'enviada'/'aceptada' si son
        terminales -- una vez aceptada no se puede editar (Notas
        Credito/Debito, Sprint 9)."""
        factura = self.obtener(empresa_id, factura_id)
        if factura.caja_id is not None:
            # Ya se entrego y se cobro: corregirla aqui la separaria de su venta.
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Esta factura es de una venta de la caja: se corrige y se reenvía desde la caja."
            )
        if factura.estado not in ("borrador", "rechazada"):
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Solo se puede editar una factura en estado borrador o rechazada."
            )
        return factura

    def validar_cliente(self, empresa_id: uuid.UUID, cliente_id: uuid.UUID) -> Cliente:
        cliente = self.db.execute(
            select(Cliente).where(
                Cliente.id == cliente_id, Cliente.empresa_id == empresa_id, Cliente.eliminado.is_(None)
            )
        ).scalar_one_or_none()
        if cliente is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Cliente no encontrado.")
        return cliente

    def construir_lineas(
        self, empresa_id: uuid.UUID, lineas_data: list[LineaFacturaRequest]
    ) -> list[FacturaLinea]:
        lineas = []
        for linea_data in lineas_data:
            producto = self.db.execute(
                select(Producto).where(
                    Producto.id == linea_data.producto_id,
                    Producto.empresa_id == empresa_id,
                    Producto.eliminado.is_(None),
                )
            ).scalar_one_or_none()
            if producto is None:
                raise HTTPException(status.HTTP_404_NOT_FOUND, f"Producto {linea_data.producto_id} no encontrado.")

            cantidad = linea_data.cantidad
            precio_unitario = (
                float(linea_data.precio_unitario) if linea_data.precio_unitario is not None else float(producto.precio)
            )
            tarifa = float(producto.tarifa_impuesto)
            try:
                calculo = calcular_linea(
                    cantidad, precio_unitario, tarifa, round(cantidad * float(producto.valor_impuesto_excluido), 2)
                )
            except ValueError as exc:
                raise HTTPException(
                    status.HTTP_400_BAD_REQUEST, f"Producto '{producto.nombre}': {exc}"
                ) from exc

            lineas.append(
                FacturaLinea(
                    producto_id=producto.id,
                    codigo=producto.codigo,
                    descripcion=producto.descripcion or producto.nombre,
                    unidad_medida=producto.unidad_medida,
                    cantidad=cantidad,
                    precio_unitario=precio_unitario,
                    tributo=producto.tributo,
                    tarifa_impuesto=tarifa,
                    subtotal_linea=calculo.subtotal_linea,
                    valor_impuesto_excluido=calculo.valor_impuesto_excluido,
                    impuesto_linea=calculo.impuesto_linea,
                    total_linea=calculo.total_linea,
                )
            )
        return lineas

    @staticmethod
    def totales(lineas: list[FacturaLinea]) -> tuple[float, float, float]:
        subtotal = round(sum(float(linea.subtotal_linea) for linea in lineas), 2)
        total_impuestos = round(sum(float(linea.impuesto_linea) for linea in lineas), 2)
        return subtotal, total_impuestos, round(subtotal + total_impuestos, 2)

    def crear_borrador(self, empresa_id: uuid.UUID, data: CrearFacturaRequest) -> Factura:
        self.validar_cliente(empresa_id, data.cliente_id)
        lineas = self.construir_lineas(empresa_id, data.lineas)
        subtotal, total_impuestos, total = self.totales(lineas)

        factura = Factura(
            empresa_id=empresa_id,
            cliente_id=data.cliente_id,
            fecha=data.fecha,
            notas=data.notas,
            estado="borrador",
            subtotal=subtotal,
            total_impuestos=total_impuestos,
            total=total,
            lineas=lineas,
        )
        self.db.add(factura)
        self.db.commit()
        self.db.refresh(factura)
        return self.obtener(empresa_id, factura.id)

    @envio_exclusivo
    def actualizar_borrador(
        self, empresa_id: uuid.UUID, factura_id: uuid.UUID, data: ActualizarFacturaRequest
    ) -> Factura:
        factura = self._obtener_editable(empresa_id, factura_id)
        self.validar_cliente(empresa_id, data.cliente_id)
        lineas = self.construir_lineas(empresa_id, data.lineas)
        subtotal, total_impuestos, total = self.totales(lineas)

        if factura.estado == "rechazada":
            # Corregir una factura rechazada la vuelve a dejar como borrador.
            # consecutivo/numero_completo NO se limpian: un rechazo (legalStatus
            # REJECTED, la DIAN si vio el intento) se reenvia con el MISMO numero
            # -- confirmado contra el sandbox real que Alegra acepta reenviar el
            # mismo `number` varias veces mientras no quede ACCEPTED, generando
            # un invoice.id/cufe nuevo cada vez (ver docs/alegra-investigacion.md,
            # hallazgo de idempotencia). El resto si son datos del intento
            # anterior y no del documento, esos se limpian.
            factura.estado = "borrador"
            factura.alegra_invoice_id = None
            factura.cufe = None
            factura.qr_code_content = None
            factura.firma_digital = None
            factura.razon_rechazo = None
            factura.notificaciones_dian = None
            factura.fecha_envio = None
            factura.fecha_respuesta = None

        factura.cliente_id = data.cliente_id
        factura.fecha = data.fecha
        factura.notas = data.notas
        factura.subtotal = subtotal
        factura.total_impuestos = total_impuestos
        factura.total = total
        factura.lineas = lineas

        self.db.add(factura)
        self.db.commit()
        self.db.refresh(factura)
        return self.obtener(empresa_id, factura.id)

    def duplicar(self, empresa_id: uuid.UUID, factura_id: uuid.UUID) -> Factura:
        """Crea un borrador nuevo con el cliente, las lineas y la forma/metodo
        de pago de otra factura (en cualquier estado). La fecha pasa a hoy y
        las lineas se reconstruyen desde el catalogo actual -- igual que al
        guardar un borrador a mano -- asi un producto eliminado falla con 404
        en vez de copiar un snapshot que ya no se podria editar."""
        original = self.obtener(empresa_id, factura_id)
        copia = self.crear_borrador(
            empresa_id,
            CrearFacturaRequest(
                cliente_id=original.cliente_id,
                fecha=hoy_colombia(),
                lineas=[
                    LineaFacturaRequest(
                        producto_id=linea.producto_id,
                        cantidad=float(linea.cantidad),
                        # Precio 0 (producto sin precio) no pasa el validador del request.
                        precio_unitario=float(linea.precio_unitario) or None,
                    )
                    for linea in original.lineas
                ],
                notas=original.notas,
            ),
        )
        copia.forma_pago = original.forma_pago
        copia.metodo_pago = original.metodo_pago
        self.db.add(copia)
        self.db.commit()
        return self.obtener(empresa_id, copia.id)

    @envio_exclusivo
    def eliminar_borrador(self, empresa_id: uuid.UUID, factura_id: uuid.UUID) -> None:
        factura = self._obtener_editable(empresa_id, factura_id)
        factura.eliminado = datetime.now(timezone.utc)
        self.db.add(factura)
        self.db.commit()

    @envio_exclusivo
    def enviar(
        self,
        empresa_id: uuid.UUID,
        factura_id: uuid.UUID,
        forma_pago: str,
        metodo_pago: str,
        fecha_vencimiento: date_cls | None = None,
    ) -> Factura:
        factura = self._obtener_editable(empresa_id, factura_id)
        empresa = self.db.get(Empresa, empresa_id)
        if not empresa or not empresa.id_alegra:
            raise HTTPException(status.HTTP_409_CONFLICT, "Tu empresa todavía no está habilitada para emitir documentos electrónicos. Escríbenos para activarla.")

        HabilitacionDianService(self.db, self._alegra_client).verificar_habilitada(empresa_id, "facturacion")

        resolucion_service = ResolucionDianService(self.db, self._alegra_client)
        resolucion = resolucion_service.obtener_o_404(empresa_id, factura.caja_id)
        if resolucion.fecha_fin < date_cls.today():
            raise HTTPException(status.HTTP_409_CONFLICT, "La Resolucion DIAN configurada ya esta vencida.")

        verificar_cupo_disponible(self.db, empresa_id, producto_de_factura(factura))
        inventario = InventarioDocumentos(self.db)
        inventario.exigir_existencias(empresa, factura)
        credito = CreditoFacturas(self.db)
        if forma_pago == FORMA_PAGO_CREDITO:
            credito.exigir_credito(factura)

        # Reenvio de una factura rechazada: reutiliza el numero ya asignado (ver
        # actualizar_borrador) en vez de pedir uno nuevo.
        es_reenvio = factura.consecutivo is not None
        consecutivo = (
            factura.consecutivo
            if es_reenvio
            else resolucion_service.incrementar_consecutivo(empresa_id, factura.caja_id)
        )
        payload = self._construir_payload_alegra(
            empresa, resolucion, factura, consecutivo, forma_pago, metodo_pago, fecha_vencimiento
        )

        try:
            respuesta = self._alegra_client.create_invoice(payload)
        except AlegraApiError as exc:
            # Alegra respondio (rechazo por dato invalido, resolucion, etc.) --
            # es un error del request, no una falla de infraestructura, por
            # eso 400 y no 502 (que aqui confundia al frontend con una caida
            # del gateway). Un 4xx significa que no creo ningun documento: si el
            # numero se pidio en este intento (no es un reenvio, que ya lo
            # traia) se devuelve para no dejar un hueco en la resolucion DIAN.
            if not es_reenvio:
                resolucion_service.revertir_consecutivo(empresa_id, consecutivo, factura.caja_id)
            raise HTTPException(status.HTTP_400_BAD_REQUEST, map_alegra_error(exc.status_code, exc.body)) from exc
        except AlegraTransientError as exc:
            raise HTTPException(
                status.HTTP_502_BAD_GATEWAY,
                "El servicio de facturación electrónica no está respondiendo en este momento. Intenta de nuevo en unos minutos.",
            ) from exc

        self._aplicar_respuesta_envio(factura, resolucion, consecutivo, forma_pago, metodo_pago, fecha_vencimiento, respuesta)

        self.db.add(factura)
        inventario.al_aceptar_factura(factura)
        credito.al_enviar_factura(factura)
        self.db.commit()
        self.db.refresh(factura)

        factura_actualizada = self.obtener(empresa_id, factura.id)
        notificar_factura_aceptada(self.db, factura_actualizada, self._alegra_client)
        return factura_actualizada

    @staticmethod
    def _aplicar_respuesta_envio(
        factura: Factura,
        resolucion,
        consecutivo: int,
        forma_pago: str,
        metodo_pago: str,
        fecha_vencimiento: date_cls | None,
        respuesta: dict,
    ) -> None:
        invoice = respuesta.get("invoice") or {}
        factura.consecutivo = consecutivo
        factura.numero_completo = invoice.get("fullNumber") or f"{resolucion.prefijo}{consecutivo}"
        factura.forma_pago = forma_pago
        factura.metodo_pago = metodo_pago
        factura.fecha_vencimiento = fecha_vencimiento
        factura.alegra_invoice_id = invoice.get("id")
        factura.cufe = invoice.get("cufe")
        factura.qr_code_content = invoice.get("qrCodeContent")
        factura.fecha_envio = datetime.now(timezone.utc)
        # Cada envio es un documento nuevo ante Alegra/la DIAN (invoice.id
        # nuevo) -- la firma cacheada de un intento anterior (rechazado o no)
        # ya no corresponde a este documento.
        factura.firma_digital = None

        if not aplicar_estado_legal_factura(factura, invoice):
            # Alegra todavia no tiene la respuesta de la DIAN -- queda en
            # 'enviada' hasta que la resuelva el webhook o la reconciliacion
            # (ver reconciliacion_documentos.py).
            factura.estado = "enviada"
            factura.razon_rechazo = None
            factura.notificaciones_dian = (invoice.get("governmentResponse") or {}).get("errorMessages") or None

    @staticmethod
    def _construir_payload_alegra(
        empresa: Empresa,
        resolucion,
        factura: Factura,
        consecutivo: int,
        forma_pago: str,
        metodo_pago: str,
        fecha_vencimiento: date_cls | None = None,
    ) -> dict:
        items = []
        # taxableTotal ("Base Imponible") de la DIAN debe ser exactamente la
        # suma de los taxableAmount de las lineas que SI llevan impuesto, no
        # el subtotal de todas las lineas -- si se mezclan lineas con y sin
        # impuesto, incluir las sin impuesto ahi produce el rechazo real
        # "Regla FAU04: Base Imponible es distinto a la suma de los valores
        # de las bases imponibles de todas lineas de detalle" (verificado
        # contra el sandbox).
        taxable_total = 0.0
        for linea in factura.lineas:
            item = {
                "description": linea.descripcion,
                "price": float(linea.precio_unitario),
                "quantity": float(linea.cantidad),
                "unitCode": linea.unidad_medida,
                "subtotal": float(linea.subtotal_linea),
                "taxAmount": float(linea.impuesto_linea),
            }
            if linea.tributo and float(linea.tarifa_impuesto) > 0:
                # La base del IVA excluye el impuesto monofasico embebido en el
                # subtotal (validado en sandbox: DIAN acepta taxableAmount < subtotal).
                base_iva = base_gravable_iva(linea.subtotal_linea, linea.valor_impuesto_excluido)
                item["taxes"] = [
                    {
                        "taxCode": linea.tributo,
                        "taxAmount": float(linea.impuesto_linea),
                        "taxPercentage": _tarifa_a_string(float(linea.tarifa_impuesto)),
                        "taxableAmount": base_iva,
                    }
                ]
                taxable_total += base_iva
            items.append(item)

        payload = {
            "documentType": "01",
            "number": consecutivo,
            "prefix": resolucion.prefijo,
            "company": {"id": empresa.id_alegra},
            "resolution": {
                "resolutionNumber": resolucion.numero_resolucion,
                "prefix": resolucion.prefijo,
                "minNumber": resolucion.rango_minimo,
                "maxNumber": resolucion.rango_maximo,
                "startDate": resolucion.fecha_inicio.isoformat(),
                "endDate": resolucion.fecha_fin.isoformat(),
                "technicalKey": resolucion.technical_key,
            },
            "customer": _construir_customer_alegra(factura.cliente),
            "items": items,
            "totalAmounts": {
                "grossTotal": float(factura.subtotal),
                "taxableTotal": round(taxable_total, 2),
                "taxTotal": float(factura.total_impuestos),
                "discountTotal": 0,
                "chargeTotal": 0,
                "advanceTotal": 0,
                "payableTotal": float(factura.total),
                "currencyCode": "COP",
            },
            "payments": [_construir_pago(forma_pago, metodo_pago, float(factura.total), fecha_vencimiento)],
        }
        # `note` (<Note> DIAN) es un arreglo con minItems 1 y textos no vacios:
        # se omite si la factura no tiene notas en vez de mandar [] o [""].
        if factura.notas:
            payload["note"] = [factura.notas]
        return payload


def aplicar_estado_legal_factura(factura: Factura, invoice: dict) -> bool:
    """`invoice` de Alegra (respuesta de POST o GET /invoices, o el payload
    del webhook emissionFinished -- mismo shape). Ver estado_legal.py."""
    return aplicar_estado_legal(
        factura, invoice, campo_codigo="cufe", mensaje_rechazo="La DIAN rechazo la factura."
    )


def _enviar_correo_factura(
    db: Session,
    factura: Factura,
    alegra_client: AlegraClient | None,
    email_client: EmailClient,
    destinatario: str,
    recien_emitida: bool = False,
) -> None:
    """Arma y envia el correo -- deja propagar cualquier error (XML no
    disponible, EmailSendError, etc.) para que cada llamador decida si es
    best-effort o debe reportarse. Asume que factura.estado == 'aceptada' y
    que `destinatario` ya esta resuelto -- eso lo valida el llamador.
    `recien_emitida`: ver FacturaService.obtener_url_xml."""
    servicio = FacturaService(db, alegra_client)
    url_xml = servicio.obtener_url_xml(factura.empresa_id, factura.id, recien_emitida=recien_emitida)
    xml_bytes = servicio._alegra_client.fetch_raw(url_xml)
    firma_digital = servicio.obtener_firma_digital(factura.empresa_id, factura.id, xml_bytes=xml_bytes)
    pdf_bytes = generar_representacion_pdf(db, factura, firma_digital)

    empresa = db.get(Empresa, factura.empresa_id)
    fecha_mostrar = fecha_documento_colombia(factura.fecha_envio, factura.fecha)
    subject, html = plantilla_factura_cliente(
        razon_social_emisor=empresa.razon_social,
        nombre_cliente=factura.cliente.nombre,
        numero_completo=factura.numero_completo or "",
        fecha=fecha_mostrar.strftime("%d/%m/%Y"),
        total_formateado=_formatear_cop(float(factura.total)),
        cufe=factura.cufe or "",
    )
    numero = factura.numero_completo or str(factura.id)
    attachments = construir_adjuntos(numero, factura.qr_code_content, pdf_bytes, xml_bytes)
    email_client.send(to=destinatario, subject=subject, html=html, attachments=attachments)


def notificar_factura_aceptada(
    db: Session,
    factura: Factura,
    alegra_client: AlegraClient | None = None,
    email_client: EmailClient | None = None,
) -> None:
    """Envia al cliente el QR + XML de la factura ya aceptada, best-effort.
    No atada a una instancia de FacturaService para poder llamarse tambien
    desde webhooks.py (que trabaja directo con el modelo, sin pasar por el
    servicio) -- se invoca desde los dos caminos por los que una factura
    llega a 'aceptada': FacturaService.enviar() y la reconciliacion del
    webhook. Nunca debe romper el flujo que la llama -- para el reenvio
    manual, que si debe reportar un fallo real, ver
    FacturaService.enviar_por_correo."""
    if factura.estado != "aceptada":
        return
    if not factura.cliente or not factura.cliente.correo_electronico:
        return

    try:
        _enviar_correo_factura(
            db,
            factura,
            alegra_client,
            email_client or EmailClient(),
            factura.cliente.correo_electronico,
            recien_emitida=True,
        )
    except Exception as exc:  # noqa: BLE001 -- best-effort, ver docstring.
        logger.error("No se pudo notificar la factura %s por correo: %s", factura.id, exc)

    try:
        revisar_alerta_cuota_por_empresa(db, factura.empresa_id, email_client)
    except Exception as exc:  # noqa: BLE001 -- best-effort, no debe romper el flujo del llamador.
        logger.error("No se pudo revisar la cuota de documentos de la empresa %s: %s", factura.empresa_id, exc)
