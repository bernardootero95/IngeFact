import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from src.application.cliente_service import ClienteService
from src.application.cola_dian import ColaDian
from src.application.resolucion_dian_service import ResolucionDianService
from src.application.suscripcion_service import verificar_cupo_disponible
from src.application.ventas_consulta import VentasConsulta, numero_es_de
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import EnvioDian, Factura, Venta

# Regla 90 de la DIAN: ese numero ya lo tiene otro documento.
NUMERO_YA_USADO = "procesado anteriormente"


class ReenvioVenta:
    """Volver a mandar a la DIAN una factura de la caja. Lo vendido y lo
    cobrado no cambian: solo a nombre de quien queda y, si hace falta, el numero."""

    def __init__(self, db: Session):
        self.db = db

    def reenviar(self, empresa_id: uuid.UUID, venta_id: uuid.UUID, cliente_id: uuid.UUID | None = None) -> Venta:
        venta = VentasConsulta(self.db).venta(empresa_id, venta_id)
        if venta.factura_id is None:
            raise HTTPException(status.HTTP_409_CONFLICT, "Las remisiones no se envían a la DIAN.")
        factura = self.db.execute(
            select(Factura)
            .where(Factura.id == venta.factura_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).scalar_one()
        if factura.estado == "pendiente":
            self._adelantar(factura)
        elif factura.estado == "rechazada":
            self._corregir(venta, factura, cliente_id)
        else:
            raise HTTPException(status.HTTP_409_CONFLICT, "Esa factura ya se envió a la DIAN.")
        self.db.commit()
        return venta

    def _adelantar(self, factura: Factura) -> None:
        """Solo si ya fallo: si se esta enviando, no se toca."""
        self.db.execute(
            update(EnvioDian)
            .where(EnvioDian.factura_id == factura.id, EnvioDian.error.is_not(None))
            .values(proximo=datetime.now(timezone.utc))
            .execution_options(synchronize_session=False)
        )

    def _corregir(self, venta: Venta, factura: Factura, cliente_id: uuid.UUID | None) -> None:
        verificar_cupo_disponible(self.db, venta.empresa_id, PRODUCTO_PUNTO_VENTA)
        if cliente_id and cliente_id != venta.cliente_id:
            if venta.a_credito:
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    "Esta venta es a crédito: corrige los datos del cliente, no se puede cambiar por otro.",
                )
            cliente = ClienteService(self.db).obtener(venta.empresa_id, cliente_id)
            venta.cliente_id = factura.cliente_id = cliente.id
        self._renumerar_si_hace_falta(venta, factura)
        factura.estado = "pendiente"
        for campo in (
            "alegra_invoice_id", "cufe", "qr_code_content", "firma_digital", "razon_rechazo", "notificaciones_dian",
            "fecha_envio", "fecha_respuesta",
        ):
            setattr(factura, campo, None)
        ColaDian(self.db).agregar(factura)

    def _renumerar_si_hace_falta(self, venta: Venta, factura: Factura) -> None:
        resoluciones = ResolucionDianService(self.db)
        resolucion = resoluciones.obtener_o_404(venta.empresa_id, venta.caja_id)
        if numero_es_de(resolucion, factura) and NUMERO_YA_USADO not in (factura.razon_rechazo or "").lower():
            return
        factura.consecutivo = resoluciones.tomar_consecutivo(venta.empresa_id, venta.caja_id)
        factura.numero_completo = venta.numero = f"{resolucion.prefijo}{factura.consecutivo}"
