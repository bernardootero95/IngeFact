import uuid
from datetime import datetime, timezone

import httpx
import xml.etree.ElementTree as ET
from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, selectinload

import logging

from src.application.envio_exclusivo import envio_exclusivo
from src.application.estado_legal import aplicar_estado_legal
from src.application.factura_service import _construir_customer_alegra, _construir_pago
from src.application.habilitacion_dian_service import HabilitacionDianService
from src.application.suscripcion_service import revisar_alerta_cuota_por_empresa, verificar_cupo_disponible
from src.application.correo_documento import (
    ejecutar_envio_reportando_errores,
    enviar_nota_por_correo,
    limitar_reenvio_por_correo,
    resolver_destinatario,
)
from src.application.consecutivo import revertir_consecutivo
from src.core.alegra_client import AlegraApiError, AlegraClient
from src.core.email_client import EmailClient
from src.core.alegra_errors import map_alegra_error
from src.core.calculo_linea import base_gravable_iva, calcular_linea, excluido_proporcional
from src.core.nota_credito_pdf import generar_representacion_pdf_nota_credito
from src.core.xml_utils import extraer_firma_digital
from src.domain.nota_credito import ActualizarNotaCreditoRequest, CrearNotaCreditoRequest, LineaNotaCreditoRequest
from src.infrastructure.db.models import ConsecutivoNota, Empresa, Factura, NotaCredito, NotaCreditoLinea

logger = logging.getLogger(__name__)

# Motivo "Anulacion del documento equivalente electronico" del catalogo DIAN
# conceptos_nota_credito -- usado por el atajo "Anular Factura".
MOTIVO_ANULACION = "2"

PREFIJO_NOTA_CREDITO = "NC"


def aplicar_estado_legal_nota_credito(nota: NotaCredito, credit_note: dict) -> bool:
    """`creditNote` de Alegra (POST/GET /credit-notes o webhook). Ver estado_legal.py."""
    return aplicar_estado_legal(nota, credit_note, campo_codigo="cude", mensaje_rechazo="La DIAN rechazo la nota.")


# Estados de nota que ya consumen lo acreditable de la factura.
ESTADOS_QUE_CONSUMEN = ("aceptada", "enviada")


class NotaCreditoService:
    """CRUD de Notas Credito + envio a Alegra. Scoping por empresa_id
    siempre sale del JWT (tenant.empresa_id), nunca de un campo que mande
    el cliente -- mismo criterio que FacturaService."""

    def __init__(self, db: Session, alegra_client: AlegraClient | None = None):
        self.db = db
        self._alegra_client = alegra_client or AlegraClient()

    def listar(
        self, empresa_id: uuid.UUID, estado: str | None = None, factura_id: uuid.UUID | None = None
    ) -> list[NotaCredito]:
        query = (
            select(NotaCredito)
            .where(NotaCredito.empresa_id == empresa_id, NotaCredito.eliminado.is_(None))
            .options(selectinload(NotaCredito.cliente), selectinload(NotaCredito.factura))
            .order_by(NotaCredito.creado.desc())
        )
        if estado:
            query = query.where(NotaCredito.estado == estado)
        if factura_id:
            query = query.where(NotaCredito.factura_id == factura_id)
        return list(self.db.execute(query).scalars().all())

    def obtener(self, empresa_id: uuid.UUID, nota_id: uuid.UUID) -> NotaCredito:
        nota = self.db.execute(
            select(NotaCredito)
            .where(NotaCredito.id == nota_id, NotaCredito.empresa_id == empresa_id, NotaCredito.eliminado.is_(None))
            .options(
                selectinload(NotaCredito.cliente), selectinload(NotaCredito.factura), selectinload(NotaCredito.lineas)
            )
        ).scalar_one_or_none()
        if nota is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Nota credito no encontrada.")
        return nota

    def obtener_url_xml(self, empresa_id: uuid.UUID, nota_id: uuid.UUID) -> str:
        nota = self.obtener(empresa_id, nota_id)
        if not nota.alegra_credit_note_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "Esta nota crédito todavía no fue enviada a la DIAN.")
        try:
            respuesta = self._alegra_client.get_credit_note(nota.alegra_credit_note_id)
        except AlegraApiError as exc:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, map_alegra_error(exc.status_code, exc.body))
        url = (respuesta.get("files") or {}).get("xml")
        if not url:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "El XML de este documento todavía no está disponible. Intenta de nuevo en unos minutos.")
        return url

    def obtener_firma_digital(self, empresa_id: uuid.UUID, nota_id: uuid.UUID) -> str:
        """Misma logica que FacturaService.obtener_firma_digital: la firma
        es inmutable una vez emitido el documento, se cachea tras el primer
        pedido."""
        nota = self.obtener(empresa_id, nota_id)
        if nota.firma_digital:
            return nota.firma_digital

        url = self.obtener_url_xml(empresa_id, nota_id)
        try:
            xml_bytes = self._alegra_client.fetch_raw(url)
            firma = extraer_firma_digital(xml_bytes)
        except (httpx.HTTPError, ET.ParseError) as exc:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, "No se pudo obtener la firma digital del XML.") from exc

        if not firma:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "El XML no contiene una firma digital.")

        nota.firma_digital = firma
        self.db.add(nota)
        self.db.commit()
        return firma

    def generar_pdf_representacion(self, empresa_id: uuid.UUID, nota_id: uuid.UUID) -> bytes:
        """PDF real de la representacion grafica -- solo tiene sentido para
        una nota ya aceptada (CUDE/QR/firma real)."""
        nota = self.obtener(empresa_id, nota_id)
        if not nota.cude:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Solo se puede generar el PDF de una nota ya aceptada por la DIAN."
            )
        firma_digital = self.obtener_firma_digital(empresa_id, nota_id)
        return generar_representacion_pdf_nota_credito(self.db, nota, firma_digital)

    def enviar_por_correo(
        self, empresa_id: uuid.UUID, nota_id: uuid.UUID, destinatario: str | None = None
    ) -> None:
        """Envio manual de la nota credito aceptada por correo (QR + PDF + XML).
        `destinatario` es el correo que pidio el usuario; sin el, va al
        correo del cliente. Un problema real se reporta al usuario."""
        nota = self.obtener(empresa_id, nota_id)
        if nota.estado != "aceptada":
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Solo se puede enviar por correo una nota credito aceptada."
            )
        limitar_reenvio_por_correo(empresa_id, nota.id)
        correo = resolver_destinatario(
            destinatario, nota.cliente.correo_electronico if nota.cliente else None, "El cliente de esta nota"
        )
        ejecutar_envio_reportando_errores(
            lambda: enviar_nota_por_correo(
                self, nota, tipo="credito", destinatario=correo, email_client=EmailClient()
            ),
            "No se pudo preparar el correo de la nota credito.",
        )

    def _obtener_factura_aceptada(self, empresa_id: uuid.UUID, factura_id: uuid.UUID) -> Factura:
        factura = self.db.execute(
            select(Factura)
            .where(Factura.id == factura_id, Factura.empresa_id == empresa_id, Factura.eliminado.is_(None))
            .options(selectinload(Factura.lineas), selectinload(Factura.cliente))
        ).scalar_one_or_none()
        if factura is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Factura no encontrada.")
        if factura.estado != "aceptada":
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Solo se pueden crear notas credito sobre facturas aceptadas por la DIAN."
            )
        return factura

    def disponibilidad_lineas_por_factura(self, empresa_id: uuid.UUID, factura_id: uuid.UUID) -> dict[uuid.UUID, float]:
        """Punto de entrada publico para consultar disponibilidad sin pasar
        por el resto del flujo de creacion -- usado por la ruta que alimenta
        el formulario de Nueva Nota Credito."""
        factura = self._obtener_factura_aceptada(empresa_id, factura_id)
        return self.disponibilidad_lineas(factura)

    def disponibilidad_lineas(
        self, factura: Factura, estados: tuple[str, ...] = ESTADOS_QUE_CONSUMEN
    ) -> dict[uuid.UUID, float]:
        """Cuanto de cada linea de la factura aun no se ha acreditado (varias
        notas parciales pueden coexistir sobre la misma factura). Por defecto
        cuentan las aceptadas y las 'enviada' (la DIAN aun no responde, pero
        ya se emitieron): si no, dos notas en vuelo pasaban la validacion
        cada una por su lado."""
        acreditado = dict(
            self.db.execute(
                select(NotaCreditoLinea.factura_linea_id, func.sum(NotaCreditoLinea.cantidad))
                .join(NotaCredito, NotaCreditoLinea.nota_credito_id == NotaCredito.id)
                .where(
                    NotaCredito.factura_id == factura.id,
                    NotaCredito.estado.in_(estados),
                    NotaCredito.eliminado.is_(None),
                )
                .group_by(NotaCreditoLinea.factura_linea_id)
            ).all()
        )
        return {
            linea.id: float(linea.cantidad) - float(acreditado.get(linea.id, 0)) for linea in factura.lineas
        }

    def _obtener_editable(self, empresa_id: uuid.UUID, nota_id: uuid.UUID) -> NotaCredito:
        """Editable/reenviable en 'borrador' y tambien en 'rechazada' --
        mismo criterio que Factura._obtener_editable: una nota rechazada
        por la DIAN no es un callejon sin salida, el usuario debe poder
        corregir y reenviar (con un consecutivo nuevo, ver enviar())."""
        nota = self.obtener(empresa_id, nota_id)
        if nota.estado not in ("borrador", "rechazada"):
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Solo se puede editar una nota credito en estado borrador o rechazada."
            )
        return nota

    def _construir_lineas(
        self, factura: Factura, lineas_data: list[LineaNotaCreditoRequest]
    ) -> list[NotaCreditoLinea]:
        disponibilidad = self.disponibilidad_lineas(factura)
        factura_lineas_por_id = {linea.id: linea for linea in factura.lineas}

        lineas = []
        for linea_data in lineas_data:
            factura_linea = factura_lineas_por_id.get(linea_data.factura_linea_id)
            if factura_linea is None:
                raise HTTPException(
                    status.HTTP_404_NOT_FOUND, f"La linea {linea_data.factura_linea_id} no pertenece a esta factura."
                )
            disponible = disponibilidad.get(factura_linea.id, 0)
            if linea_data.cantidad > disponible:
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    f"La cantidad a acreditar de '{factura_linea.descripcion}' ({linea_data.cantidad}) "
                    f"supera lo disponible ({disponible}).",
                )

            cantidad = linea_data.cantidad
            precio_unitario = float(factura_linea.precio_unitario)
            tarifa = float(factura_linea.tarifa_impuesto)
            calculo = calcular_linea(
                cantidad,
                precio_unitario,
                tarifa,
                excluido_proporcional(
                    factura_linea.valor_impuesto_excluido,
                    factura_linea.cantidad,
                    cantidad,
                    round(cantidad * precio_unitario, 2),
                ),
            )

            lineas.append(
                NotaCreditoLinea(
                    factura_linea_id=factura_linea.id,
                    codigo=factura_linea.codigo,
                    descripcion=factura_linea.descripcion,
                    unidad_medida=factura_linea.unidad_medida,
                    cantidad=cantidad,
                    precio_unitario=precio_unitario,
                    tributo=factura_linea.tributo,
                    tarifa_impuesto=tarifa,
                    subtotal_linea=calculo.subtotal_linea,
                    valor_impuesto_excluido=calculo.valor_impuesto_excluido,
                    impuesto_linea=calculo.impuesto_linea,
                    total_linea=calculo.total_linea,
                )
            )
        return lineas

    @staticmethod
    def _totales(lineas: list[NotaCreditoLinea]) -> tuple[float, float, float]:
        subtotal = round(sum(float(linea.subtotal_linea) for linea in lineas), 2)
        total_impuestos = round(sum(float(linea.impuesto_linea) for linea in lineas), 2)
        return subtotal, total_impuestos, round(subtotal + total_impuestos, 2)

    def crear_borrador(
        self, empresa_id: uuid.UUID, factura_id: uuid.UUID, data: CrearNotaCreditoRequest
    ) -> NotaCredito:
        factura = self._obtener_factura_aceptada(empresa_id, factura_id)
        lineas = self._construir_lineas(factura, data.lineas)
        subtotal, total_impuestos, total = self._totales(lineas)

        nota = NotaCredito(
            empresa_id=empresa_id,
            factura_id=factura.id,
            cliente_id=factura.cliente_id,
            fecha=factura.fecha,
            motivo_codigo=data.motivo_codigo,
            estado="borrador",
            subtotal=subtotal,
            total_impuestos=total_impuestos,
            total=total,
            lineas=lineas,
        )
        self.db.add(nota)
        self.db.commit()
        self.db.refresh(nota)
        return self.obtener(empresa_id, nota.id)

    @envio_exclusivo
    def actualizar_borrador(
        self, empresa_id: uuid.UUID, nota_id: uuid.UUID, data: ActualizarNotaCreditoRequest
    ) -> NotaCredito:
        nota = self._obtener_editable(empresa_id, nota_id)
        factura = self._obtener_factura_aceptada(empresa_id, nota.factura_id)
        lineas = self._construir_lineas(factura, data.lineas)
        subtotal, total_impuestos, total = self._totales(lineas)

        if nota.estado == "rechazada":
            # Corregir una nota rechazada la vuelve a dejar como borrador.
            # consecutivo/numero_completo NO se limpian -- mismo criterio que
            # FacturaService.actualizar_borrador: se reenvia con el MISMO numero.
            # El resto si son datos del intento anterior y se limpian.
            nota.estado = "borrador"
            nota.alegra_credit_note_id = None
            nota.cude = None
            nota.qr_code_content = None
            nota.firma_digital = None
            nota.razon_rechazo = None
            nota.notificaciones_dian = None
            nota.fecha_envio = None
            nota.fecha_respuesta = None

        nota.motivo_codigo = data.motivo_codigo
        nota.subtotal = subtotal
        nota.total_impuestos = total_impuestos
        nota.total = total
        nota.lineas = lineas

        self.db.add(nota)
        self.db.commit()
        self.db.refresh(nota)
        return self.obtener(empresa_id, nota.id)

    @envio_exclusivo
    def eliminar_borrador(self, empresa_id: uuid.UUID, nota_id: uuid.UUID) -> None:
        nota = self._obtener_editable(empresa_id, nota_id)
        nota.eliminado = datetime.now(timezone.utc)
        self.db.add(nota)
        self.db.commit()

    def _incrementar_consecutivo(self, empresa_id: uuid.UUID, tipo: str = "credito") -> int:
        """INSERT ... ON CONFLICT DO UPDATE atomico -- a diferencia de
        ResolucionDian (una fila ya sembrada por empresa), aqui la fila de
        contador puede no existir todavia para esta empresa/tipo, asi que
        un UPDATE simple no alcanza en el primer envio."""
        stmt = insert(ConsecutivoNota).values(empresa_id=empresa_id, tipo=tipo, consecutivo_actual=1)
        stmt = stmt.on_conflict_do_update(
            index_elements=["empresa_id", "tipo"],
            set_={"consecutivo_actual": ConsecutivoNota.consecutivo_actual + 1},
        ).returning(ConsecutivoNota.consecutivo_actual)
        resultado = self.db.execute(stmt)
        consecutivo = resultado.scalar_one()
        self.db.commit()
        return consecutivo

    def _revertir_consecutivo(self, empresa_id: uuid.UUID, consecutivo: int, tipo: str = "credito") -> bool:
        """Deshace _incrementar_consecutivo() cuando Alegra rechazo el envio con un
        4xx (no creo ninguna nota). Mismo criterio que
        ResolucionDianService.revertir_consecutivo."""
        return revertir_consecutivo(
            self.db,
            ConsecutivoNota,
            consecutivo,
            ConsecutivoNota.empresa_id == empresa_id,
            ConsecutivoNota.tipo == tipo,
            empresa_id=empresa_id,
        )

    @envio_exclusivo
    def enviar(self, empresa_id: uuid.UUID, nota_id: uuid.UUID) -> NotaCredito:
        nota = self._obtener_editable(empresa_id, nota_id)
        factura = self._obtener_factura_aceptada(empresa_id, nota.factura_id)
        empresa = self.db.get(Empresa, empresa_id)
        if not empresa or not empresa.id_alegra:
            raise HTTPException(status.HTTP_409_CONFLICT, "Tu empresa todavía no está habilitada para emitir documentos electrónicos. Escríbenos para activarla.")
        HabilitacionDianService(self.db, self._alegra_client).verificar_habilitada(empresa_id, "facturacion")
        verificar_cupo_disponible(self.db, empresa_id)
        self._verificar_disponible_al_enviar(factura, nota)

        # Reenvio de una nota rechazada: reutiliza el numero ya asignado (ver
        # actualizar_borrador) en vez de pedir uno nuevo.
        es_reenvio = nota.consecutivo is not None
        consecutivo = nota.consecutivo if es_reenvio else self._incrementar_consecutivo(empresa_id, "credito")
        payload = self._construir_payload_alegra(empresa, factura, nota, consecutivo)

        try:
            respuesta = self._alegra_client.create_credit_note(payload)
        except AlegraApiError as exc:
            if not es_reenvio:
                self._revertir_consecutivo(empresa_id, consecutivo, "credito")
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, map_alegra_error(exc.status_code, exc.body))

        self._aplicar_respuesta_envio(nota, consecutivo, respuesta)
        self.db.add(nota)
        # flush (sin commit) para que disponibilidad_lineas -- que consulta
        # NotaCredito.estado por SQL -- vea el "aceptada" recien asignado a
        # esta misma nota (la sesion de test usa autoflush=False).
        self.db.flush()
        if nota.estado == "aceptada":
            self.revisar_anulacion(factura)
            self.db.add(factura)

        self.db.commit()
        self.db.refresh(nota)

        if nota.estado == "aceptada":
            try:
                revisar_alerta_cuota_por_empresa(self.db, empresa_id)
            except Exception as exc:  # noqa: BLE001 -- best-effort, no debe romper el envio.
                logger.error("No se pudo revisar la cuota de documentos de la empresa %s: %s", empresa_id, exc)

        return self.obtener(empresa_id, nota.id)

    @envio_exclusivo
    def anular_factura(self, empresa_id: uuid.UUID, factura_id: uuid.UUID) -> NotaCredito:
        """Atajo: crea y envia de una sola vez una Nota Credito por el 100%
        de las lineas disponibles de la factura, con el motivo fijo
        "Anulacion del documento equivalente electronico".

        El cupo se verifica antes de crear el borrador: si esta agotado no
        debe quedar una nota a medias (enviar() lo volveria a rechazar)."""
        # Primero la pertenencia (404 si la factura no es de esta empresa) y
        # luego el cupo, para no revelar informacion a otra empresa.
        factura = self._obtener_factura_aceptada(empresa_id, factura_id)
        HabilitacionDianService(self.db, self._alegra_client).verificar_habilitada(empresa_id, "facturacion")
        verificar_cupo_disponible(self.db, empresa_id)
        disponibilidad = self.disponibilidad_lineas(factura)
        lineas_data = [
            LineaNotaCreditoRequest(factura_linea_id=linea_id, cantidad=cantidad)
            for linea_id, cantidad in disponibilidad.items()
            if cantidad > 0
        ]
        if not lineas_data:
            raise HTTPException(status.HTTP_409_CONFLICT, "Esta factura ya esta completamente acreditada.")

        nota = self.crear_borrador(
            empresa_id, factura_id, CrearNotaCreditoRequest(motivo_codigo=MOTIVO_ANULACION, lineas=lineas_data)
        )
        return self.enviar(empresa_id, nota.id)

    def _verificar_disponible_al_enviar(self, factura: Factura, nota: NotaCredito) -> None:
        """Lo disponible se valido al crear el borrador, pero otra nota pudo
        aceptarse o enviarse despues: dos borradores de 80 sobre una factura
        de 100 acreditaban 160 (auditoria de seguridad run-2). Se revisa de
        nuevo dentro del lock de envio de la empresa (@envio_exclusivo), asi
        que nada se cuela entre esta revision y el envio."""
        disponibilidad = self.disponibilidad_lineas(factura)
        # Se suma por linea de factura: una nota guardada antes de rechazar
        # lineas repetidas podria traer la misma dos veces.
        pedido: dict[uuid.UUID, float] = {}
        descripcion: dict[uuid.UUID, str] = {}
        for linea in nota.lineas:
            pedido[linea.factura_linea_id] = pedido.get(linea.factura_linea_id, 0) + float(linea.cantidad)
            descripcion[linea.factura_linea_id] = linea.descripcion
        for factura_linea_id, cantidad in pedido.items():
            disponible = disponibilidad.get(factura_linea_id, 0)
            if cantidad > disponible + 1e-9:
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    f"La cantidad a acreditar de '{descripcion[factura_linea_id]}' ({cantidad:g}) supera lo "
                    f"disponible ({disponible:g}): otra nota crédito de esta factura ya se envió. "
                    "Edita esta nota antes de enviarla.",
                )

    def revisar_anulacion(self, factura: Factura) -> None:
        # Lock de la factura: dos notas que se aceptan a la vez (webhooks o
        # reconciliacion en paralelo) veian cada una solo la suya y ninguna
        # anulaba la factura. Con el lock, la segunda espera y ve la primera.
        self.db.execute(select(Factura.id).where(Factura.id == factura.id).with_for_update())
        # Solo las aceptadas: una nota 'enviada' todavia puede ser rechazada.
        disponibilidad = self.disponibilidad_lineas(factura, estados=("aceptada",))
        if all(cantidad <= 0 for cantidad in disponibilidad.values()):
            factura.estado = "anulada"

    @staticmethod
    def _aplicar_respuesta_envio(nota: NotaCredito, consecutivo: int, respuesta: dict) -> None:
        credit_note = respuesta.get("creditNote") or {}
        nota.consecutivo = consecutivo
        nota.numero_completo = f"{PREFIJO_NOTA_CREDITO}-{consecutivo:06d}"
        nota.alegra_credit_note_id = credit_note.get("id")
        nota.cude = credit_note.get("cude")
        nota.qr_code_content = credit_note.get("qrCodeContent")
        nota.fecha_envio = datetime.now(timezone.utc)
        # Cada envio es un documento nuevo ante Alegra/la DIAN (id nuevo) --
        # la firma cacheada de un intento anterior (rechazado o no) ya no
        # corresponde a este documento (mismo criterio que Factura).
        nota.firma_digital = None

        if not aplicar_estado_legal_nota_credito(nota, credit_note):
            nota.estado = "enviada"
            nota.razon_rechazo = None
            nota.notificaciones_dian = (credit_note.get("governmentResponse") or {}).get("errorMessages") or None

    @staticmethod
    def _construir_payload_alegra(empresa: Empresa, factura: Factura, nota: NotaCredito, consecutivo: int) -> dict:
        # El prefijo de la factura original se deriva de numero_completo (no
        # de la Resolucion DIAN actual): el prefijo pudo cambiar despues de
        # emitida esa factura, y associatedDocuments debe reflejar el
        # prefijo REAL usado en ese envio, no el vigente hoy.
        prefijo_factura = factura.numero_completo[: -len(str(factura.consecutivo))]

        items = []
        taxable_total = 0.0
        for linea in nota.lineas:
            item = {
                "description": linea.descripcion,
                "price": float(linea.precio_unitario),
                "quantity": float(linea.cantidad),
                "unitCode": linea.unidad_medida,
                "subtotal": float(linea.subtotal_linea),
                "taxAmount": float(linea.impuesto_linea),
            }
            if linea.tributo and float(linea.tarifa_impuesto) > 0:
                base_iva = base_gravable_iva(linea.subtotal_linea, linea.valor_impuesto_excluido)
                item["taxes"] = [
                    {
                        "taxCode": linea.tributo,
                        "taxAmount": float(linea.impuesto_linea),
                        "taxPercentage": str(int(round(float(linea.tarifa_impuesto)))),
                        "taxableAmount": base_iva,
                    }
                ]
                taxable_total += base_iva
            items.append(item)

        return {
            "number": consecutivo,
            "conceptCode": nota.motivo_codigo,
            "company": {"id": empresa.id_alegra},
            "customer": _construir_customer_alegra(factura.cliente),
            "associatedDocuments": [
                {
                    "date": factura.fecha.isoformat(),
                    "documentType": "01",
                    "number": factura.consecutivo,
                    "prefix": prefijo_factura,
                    "uuid": factura.cufe,
                }
            ],
            "invoicePeriod": {"startDate": factura.fecha.isoformat(), "endDate": factura.fecha.isoformat()},
            "items": items,
            "totalAmounts": {
                "grossTotal": float(nota.subtotal),
                "taxableTotal": round(taxable_total, 2),
                "taxTotal": float(nota.total_impuestos),
                "discountTotal": 0,
                "chargeTotal": 0,
                "advanceTotal": 0,
                "payableTotal": float(nota.total),
                "currencyCode": "COP",
            },
            "payments": [
                _construir_pago(
                    factura.forma_pago or "1", factura.metodo_pago or "10", float(nota.total), factura.fecha_vencimiento
                )
            ],
        }
