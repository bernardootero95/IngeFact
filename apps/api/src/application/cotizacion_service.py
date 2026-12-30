import base64
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session, selectinload

from src.application.correo_documento import (
    ejecutar_envio_reportando_errores,
    limitar_reenvio_por_correo,
    resolver_destinatario,
)
from src.application.cotizacion_limite import verificar_limite_cotizaciones
from src.application.factura_service import FacturaService
from src.core.cotizacion_pdf import generar_pdf_cotizacion
from src.core.email_client import EmailClient
from src.core.email_templates import plantilla_cotizacion_cliente
from src.core.representacion_pdf_common import formatear_cop
from src.core.tiempo import hoy_colombia
from src.domain.cotizacion import (
    ESTADOS_FACTURABLES,
    PREFIJO_COTIZACION,
    GuardarCotizacionRequest,
    esta_facturada,
    estado_visible,
)
from src.infrastructure.db.models import (
    ConsecutivoCotizacion,
    Cotizacion,
    CotizacionLinea,
    Empresa,
    Factura,
    FacturaLinea,
)

# Datos que una linea de factura y una de cotizacion tienen en comun.
_CAMPOS_LINEA = (
    "producto_id",
    "codigo",
    "descripcion",
    "unidad_medida",
    "cantidad",
    "precio_unitario",
    "tributo",
    "tarifa_impuesto",
    "subtotal_linea",
    "valor_impuesto_excluido",
    "impuesto_linea",
    "total_linea",
)


def _datos_linea(linea) -> dict:
    return {campo: getattr(linea, campo) for campo in _CAMPOS_LINEA}


class CotizacionService:
    """CRUD, emision y conversion a factura. El empresa_id sale siempre del
    JWT, igual que en FacturaService."""

    def __init__(self, db: Session):
        self.db = db
        self._facturas = FacturaService(db)

    def listar(self, empresa_id: uuid.UUID) -> list[Cotizacion]:
        return list(
            self.db.execute(
                select(Cotizacion)
                .where(Cotizacion.empresa_id == empresa_id, Cotizacion.eliminado.is_(None))
                .options(selectinload(Cotizacion.cliente), selectinload(Cotizacion.factura))
                .order_by(Cotizacion.creado.desc())
            )
            .scalars()
            .all()
        )

    def obtener(self, empresa_id: uuid.UUID, cotizacion_id: uuid.UUID, bloquear: bool = False) -> Cotizacion:
        """`bloquear` toma la fila hasta el commit: dos clics simultaneos no
        emiten ni facturan dos veces la misma cotizacion."""
        query = (
            select(Cotizacion)
            .where(
                Cotizacion.id == cotizacion_id,
                Cotizacion.empresa_id == empresa_id,
                Cotizacion.eliminado.is_(None),
            )
            .options(
                selectinload(Cotizacion.cliente), selectinload(Cotizacion.lineas), selectinload(Cotizacion.factura)
            )
        )
        if bloquear:
            query = query.with_for_update().execution_options(populate_existing=True)
        cotizacion = self.db.execute(query).scalar_one_or_none()
        if cotizacion is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Cotización no encontrada.")
        return cotizacion

    def _guardar(self, cotizacion: Cotizacion) -> Cotizacion:
        self.db.add(cotizacion)
        self.db.commit()
        self.db.expire_all()
        return self.obtener(cotizacion.empresa_id, cotizacion.id)

    def _aplicar(self, cotizacion: Cotizacion, data: GuardarCotizacionRequest) -> None:
        empresa_id = cotizacion.empresa_id
        self._facturas.validar_cliente(empresa_id, data.cliente_id)
        calculadas = self._facturas.construir_lineas(empresa_id, data.lineas)
        cotizacion.cliente_id = data.cliente_id
        cotizacion.fecha = data.fecha
        cotizacion.valida_hasta = data.valida_hasta
        cotizacion.notas = data.notas
        cotizacion.condiciones = data.condiciones
        cotizacion.subtotal, cotizacion.total_impuestos, cotizacion.total = self._facturas.totales(calculadas)
        cotizacion.lineas = [CotizacionLinea(orden=i, **_datos_linea(l)) for i, l in enumerate(calculadas)]

    def crear(self, empresa_id: uuid.UUID, data: GuardarCotizacionRequest) -> Cotizacion:
        cotizacion = Cotizacion(empresa_id=empresa_id, estado="borrador")
        self._aplicar(cotizacion, data)
        return self._guardar(cotizacion)

    def _obtener_borrador(self, empresa_id: uuid.UUID, cotizacion_id: uuid.UUID, mensaje: str) -> Cotizacion:
        cotizacion = self.obtener(empresa_id, cotizacion_id, bloquear=True)
        if cotizacion.estado != "borrador":
            raise HTTPException(status.HTTP_409_CONFLICT, mensaje)
        return cotizacion

    def actualizar(self, empresa_id: uuid.UUID, cotizacion_id: uuid.UUID, data: GuardarCotizacionRequest) -> Cotizacion:
        cotizacion = self._obtener_borrador(
            empresa_id, cotizacion_id, "Una cotización emitida no se puede editar. Duplícala para hacer una nueva."
        )
        self._aplicar(cotizacion, data)
        return self._guardar(cotizacion)

    def eliminar(self, empresa_id: uuid.UUID, cotizacion_id: uuid.UUID) -> None:
        cotizacion = self.obtener(empresa_id, cotizacion_id, bloquear=True)
        if esta_facturada(cotizacion):
            raise HTTPException(status.HTTP_409_CONFLICT, "No se puede eliminar una cotización que ya tiene factura.")
        cotizacion.eliminado = datetime.now(timezone.utc)
        self.db.commit()

    def duplicar(self, empresa_id: uuid.UUID, cotizacion_id: uuid.UUID) -> Cotizacion:
        """Borrador nuevo con fecha de hoy y los mismos dias de validez. Las
        lineas se recalculan con el catalogo actual (igual que en facturas),
        conservando el precio ofrecido."""
        original = self.obtener(empresa_id, cotizacion_id)
        hoy = hoy_colombia()
        dias: timedelta = original.valida_hasta - original.fecha
        return self.crear(
            empresa_id,
            GuardarCotizacionRequest(
                cliente_id=original.cliente_id,
                fecha=hoy,
                valida_hasta=hoy + dias,
                lineas=[
                    {
                        "producto_id": linea.producto_id,
                        "cantidad": float(linea.cantidad),
                        "precio_unitario": float(linea.precio_unitario) or None,
                    }
                    for linea in original.lineas
                ],
                notas=original.notas,
                condiciones=original.condiciones,
            ),
        )

    def _tomar_consecutivo(self, empresa_id: uuid.UUID) -> int:
        sentencia = pg_insert(ConsecutivoCotizacion).values(empresa_id=empresa_id, consecutivo_actual=1)
        return self.db.execute(
            sentencia.on_conflict_do_update(
                index_elements=[ConsecutivoCotizacion.empresa_id],
                set_={"consecutivo_actual": ConsecutivoCotizacion.consecutivo_actual + 1},
            ).returning(ConsecutivoCotizacion.consecutivo_actual)
        ).scalar_one()

    def emitir(self, empresa_id: uuid.UUID, cotizacion_id: uuid.UUID) -> Cotizacion:
        """Le asigna numero; desde aqui se puede descargar, enviar y facturar.
        El consecutivo se toma ANTES de revisar el limite: esa fila queda
        bloqueada hasta el commit, asi dos emisiones no comparten el conteo.
        Si algo falla, el rollback devuelve el numero."""
        try:
            consecutivo = self._tomar_consecutivo(empresa_id)
            cotizacion = self._obtener_borrador(empresa_id, cotizacion_id, "Esta cotización ya fue emitida.")
            if cotizacion.valida_hasta < hoy_colombia():
                raise HTTPException(
                    status.HTTP_409_CONFLICT, "La fecha de validez ya pasó. Cámbiala antes de emitir la cotización."
                )
            verificar_limite_cotizaciones(self.db, empresa_id)
        except HTTPException:
            self.db.rollback()
            raise
        cotizacion.consecutivo = consecutivo
        cotizacion.numero_completo = f"{PREFIJO_COTIZACION}{consecutivo}"
        cotizacion.fecha_emision = datetime.now(timezone.utc)
        cotizacion.estado = "emitida"
        return self._guardar(cotizacion)

    def responder(self, empresa_id: uuid.UUID, cotizacion_id: uuid.UUID, estado: str) -> Cotizacion:
        cotizacion = self.obtener(empresa_id, cotizacion_id, bloquear=True)
        self._exigir_emitida(cotizacion)
        if esta_facturada(cotizacion):
            raise HTTPException(status.HTTP_409_CONFLICT, "Esta cotización ya tiene factura.")
        cotizacion.estado = estado
        return self._guardar(cotizacion)

    def facturar(self, empresa_id: uuid.UUID, cotizacion_id: uuid.UUID) -> Factura:
        """Crea el borrador de la factura con los valores que se ofrecieron
        (no los recalcula con el catalogo). El usuario lo revisa y lo envia."""
        cotizacion = self.obtener(empresa_id, cotizacion_id, bloquear=True)
        self._exigir_emitida(cotizacion)
        if esta_facturada(cotizacion):
            raise HTTPException(status.HTTP_409_CONFLICT, "Esta cotización ya tiene factura.")
        if estado_visible(cotizacion, hoy_colombia()) not in ESTADOS_FACTURABLES:
            raise HTTPException(status.HTTP_409_CONFLICT, "No se puede facturar una cotización rechazada.")
        factura = Factura(
            empresa_id=empresa_id,
            cliente_id=cotizacion.cliente_id,
            fecha=hoy_colombia(),
            notas=cotizacion.notas,
            estado="borrador",
            subtotal=cotizacion.subtotal,
            total_impuestos=cotizacion.total_impuestos,
            total=cotizacion.total,
            lineas=[FacturaLinea(**_datos_linea(linea)) for linea in cotizacion.lineas],
        )
        cotizacion.factura = factura
        cotizacion.estado = "aceptada"
        self.db.commit()
        return self._facturas.obtener(empresa_id, factura.id)

    @staticmethod
    def _exigir_emitida(cotizacion: Cotizacion) -> None:
        if cotizacion.estado == "borrador":
            raise HTTPException(status.HTTP_409_CONFLICT, "Primero emite la cotización.")

    def generar_pdf(self, empresa_id: uuid.UUID, cotizacion_id: uuid.UUID) -> bytes:
        cotizacion = self.obtener(empresa_id, cotizacion_id)
        self._exigir_emitida(cotizacion)
        return generar_pdf_cotizacion(self.db, cotizacion)

    def enviar_por_correo(
        self, empresa_id: uuid.UUID, cotizacion_id: uuid.UUID, destinatario: str | None = None
    ) -> None:
        cotizacion = self.obtener(empresa_id, cotizacion_id)
        self._exigir_emitida(cotizacion)
        limitar_reenvio_por_correo(empresa_id, cotizacion.id)
        correo = resolver_destinatario(
            destinatario, cotizacion.cliente.correo_electronico, "El cliente de esta cotización"
        )
        ejecutar_envio_reportando_errores(
            lambda: self._enviar_correo(cotizacion, correo), "No se pudo preparar el correo de la cotización."
        )

    def _enviar_correo(self, cotizacion: Cotizacion, correo: str) -> None:
        pdf = generar_pdf_cotizacion(self.db, cotizacion)
        empresa = self.db.get(Empresa, cotizacion.empresa_id)
        asunto, html = plantilla_cotizacion_cliente(
            razon_social_emisor=empresa.razon_social,
            correo_emisor=empresa.correo_electronico,
            nombre_cliente=cotizacion.cliente.nombre,
            numero_completo=cotizacion.numero_completo,
            valida_hasta=cotizacion.valida_hasta.strftime("%d/%m/%Y"),
            total_formateado=formatear_cop(float(cotizacion.total)),
        )
        EmailClient().send(
            to=correo,
            subject=asunto,
            html=html,
            attachments=[
                {"filename": f"{cotizacion.numero_completo}.pdf", "content": base64.b64encode(pdf).decode("ascii")}
            ],
        )
