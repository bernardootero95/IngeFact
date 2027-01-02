"""Las facturas de la caja salen a la DIAN despues de la venta, sin que el
cajero espere. Se intenta apenas se vende y, si no hay conexion, cada vez mas
espaciado hasta lograrlo.

Nunca se emite dos veces: cada envio se aparta antes de intentarlo (`proximo`
queda en el futuro) y va con una clave con la que Alegra devuelve el mismo
documento si ya lo habia creado. Por eso no usa envio_exclusivo, que haria
esperar a la oficina; el cupo ya lo aparto la venta."""

import logging
import threading
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from src.application.factura_service import FacturaService, notificar_factura_aceptada
from src.application.inventario_documentos import InventarioDocumentos
from src.application.resolucion_dian_service import ResolucionDianService
from src.core.alegra_client import AlegraApiError, AlegraClient, AlegraTransientError
from src.core.alegra_errors import map_alegra_error
from src.domain.factura import FORMA_PAGO_CREDITO
from src.domain.medio_pago import MEDIOS_PAGO
from src.infrastructure.db.models import Empresa, EnvioDian, Factura, Venta
from src.infrastructure.db.session import SessionLocal

logger = logging.getLogger(__name__)

# Mas que lo que tarda Alegra en responder o cortar: mientras tanto nadie mas lo toma.
RESERVA = timedelta(minutes=3)
ESPERA_INICIAL = timedelta(seconds=20)
ESPERA_MAXIMA = timedelta(minutes=30)
CADA_SEGUNDOS = 20
MAX_POR_VUELTA = 50
# Credenciales, limite de solicitudes o envio en curso: no es culpa de la factura.
CODIGOS_PASAJEROS = (401, 403, 408, 409, 425, 429)
SIN_SERVICIO = "El servicio de facturación electrónica no está respondiendo. Se vuelve a intentar solo."


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def _espera(intentos: int) -> timedelta:
    return min(ESPERA_INICIAL * 2 ** min(intentos - 1, 10), ESPERA_MAXIMA)


def pagos_alegra(venta: Venta) -> list[dict]:
    """Un pago por codigo DIAN, y lo que quedo debiendo."""
    por_codigo: dict[str, float] = {}
    for pago in venta.pagos:
        codigo = MEDIOS_PAGO[pago.medio].codigo_dian
        por_codigo[codigo] = round(por_codigo.get(codigo, 0) + float(pago.valor), 2)
    pagos = [{"paymentForm": "1", "paymentMethod": c, "amount": v} for c, v in por_codigo.items()]
    if venta.a_credito:
        pagos.append(
            {
                "paymentForm": FORMA_PAGO_CREDITO, "paymentMethod": "ZZZ", "amount": float(venta.a_credito),
                "paymentDueDate": venta.vencimiento.isoformat(),
            }
        )
    return pagos


class ColaDian:
    def __init__(self, db: Session, alegra_client: AlegraClient | None = None):
        self.db = db
        self._alegra_client = alegra_client

    def agregar(self, factura: Factura) -> None:
        """No hace commit: la factura y su envio se guardan juntos."""
        self.db.add(EnvioDian(factura_id=factura.id, proximo=_ahora()))

    def pendientes(self) -> list[uuid.UUID]:
        return list(
            self.db.execute(
                select(EnvioDian.factura_id)
                .where(EnvioDian.proximo <= _ahora())
                .order_by(EnvioDian.proximo)
                .limit(MAX_POR_VUELTA)
            ).scalars()
        )

    def enviar(self, factura_id: uuid.UUID) -> str | None:
        """El estado en que quedo; None si no le tocaba o ya lo tiene otro."""
        envio = self._apartar(factura_id)
        if envio is None:
            return None
        clave, intentos = envio
        try:
            payload = self._payload(factura_id)
            # Sin transaccion abierta mientras responde Alegra.
            self.db.commit()
            respuesta = (self._alegra_client or AlegraClient()).create_invoice(payload, clave=str(clave))
        except AlegraApiError as exc:
            if exc.status_code not in CODIGOS_PASAJEROS:
                return self._rechazar(factura_id, map_alegra_error(exc.status_code, exc.body))
            logger.error("Alegra no recibio la factura %s: %s", factura_id, exc)
            return self._aplazar(factura_id, intentos)
        except AlegraTransientError as exc:
            logger.warning("Sin respuesta de Alegra para la factura %s: %s", factura_id, exc)
            return self._aplazar(factura_id, intentos)
        except Exception:  # noqa: BLE001 -- una factura con problemas no detiene a las demas.
            logger.exception("No se pudo enviar la factura %s", factura_id)
            self.db.rollback()
            return self._aplazar(factura_id, intentos)
        return self._terminar(factura_id, respuesta)

    # --- Internos ------------------------------------------------------------

    def _apartar(self, factura_id: uuid.UUID) -> tuple[uuid.UUID, int] | None:
        fila = self.db.execute(
            update(EnvioDian)
            .where(EnvioDian.factura_id == factura_id, EnvioDian.proximo <= _ahora())
            .values(proximo=_ahora() + RESERVA, intentos=EnvioDian.intentos + 1)
            .returning(EnvioDian.clave, EnvioDian.intentos)
            .execution_options(synchronize_session=False)
        ).first()
        self.db.commit()
        return tuple(fila) if fila else None

    def _payload(self, factura_id: uuid.UUID) -> dict:
        factura = self.db.get(Factura, factura_id)
        venta = self.db.execute(select(Venta).where(Venta.factura_id == factura_id)).scalar_one()
        resolucion = ResolucionDianService(self.db).obtener_o_404(factura.empresa_id, factura.caja_id)
        payload = FacturaService._construir_payload_alegra(
            self.db.get(Empresa, factura.empresa_id), resolucion, factura, factura.consecutivo, factura.forma_pago,
            factura.metodo_pago, factura.fecha_vencimiento,
        )
        return payload | {"payments": pagos_alegra(venta)}

    def _pendiente(self, factura_id: uuid.UUID) -> Factura | None:
        """La factura bloqueada, si nadie la resolvio mientras tanto."""
        factura = self.db.execute(
            select(Factura)
            .where(Factura.id == factura_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).scalar_one()
        return factura if factura.estado == "pendiente" else None

    def _sacar(self, factura_id: uuid.UUID) -> None:
        self.db.execute(
            delete(EnvioDian).where(EnvioDian.factura_id == factura_id).execution_options(synchronize_session=False)
        )

    def _aplazar(self, factura_id: uuid.UUID, intentos: int) -> str:
        self.db.execute(
            update(EnvioDian)
            .where(EnvioDian.factura_id == factura_id)
            .values(proximo=_ahora() + _espera(intentos), error=SIN_SERVICIO)
            .execution_options(synchronize_session=False)
        )
        self.db.commit()
        return "pendiente"

    def _rechazar(self, factura_id: uuid.UUID, motivo: str) -> str:
        factura = self._pendiente(factura_id)
        if factura is not None:
            factura.estado = "rechazada"
            factura.razon_rechazo = motivo
        self._sacar(factura_id)
        self.db.commit()
        return "rechazada"

    def _terminar(self, factura_id: uuid.UUID, respuesta: dict) -> str | None:
        factura = self._pendiente(factura_id)
        if factura is None:
            self._sacar(factura_id)
            self.db.commit()
            return None
        resolucion = ResolucionDianService(self.db).obtener_o_404(factura.empresa_id, factura.caja_id)
        FacturaService._aplicar_respuesta_envio(
            factura, resolucion, factura.consecutivo, factura.forma_pago, factura.metodo_pago,
            factura.fecha_vencimiento, respuesta,
        )
        InventarioDocumentos(self.db).al_aceptar_factura(factura)
        self._sacar(factura_id)
        self.db.commit()
        notificar_factura_aceptada(self.db, factura, self._alegra_client)
        return factura.estado


def enviar_en_segundo_plano(factura_id: uuid.UUID) -> None:
    """Con su propia sesion: la de la venta ya se cerro."""
    with SessionLocal() as db:
        ColaDian(db).enviar(factura_id)


def procesar_pendientes() -> None:
    with SessionLocal() as db:
        facturas = ColaDian(db).pendientes()
    for factura_id in facturas:
        enviar_en_segundo_plano(factura_id)


class TrabajadorDian:
    """Hilo que recoge lo que no salio al vender. Puede haber uno por proceso:
    cada envio lo toma uno solo."""

    def __init__(self, cada: float = CADA_SEGUNDOS):
        self._cada = cada
        self._detener = threading.Event()
        self._hilo = threading.Thread(target=self._correr, name="cola-dian", daemon=True)

    def iniciar(self) -> None:
        self._hilo.start()

    def detener(self) -> None:
        self._detener.set()

    def _correr(self) -> None:
        while not self._detener.wait(self._cada):
            try:
                procesar_pendientes()
            except Exception:  # noqa: BLE001 -- el hilo no puede morir por un fallo pasajero.
                logger.exception("No se pudo revisar la cola de la DIAN")
