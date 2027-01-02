import logging
import uuid

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from src.core.alegra_client import AlegraClient
from src.application.consecutivo import revertir_consecutivo
from src.application.resoluciones_alegra import consultar_resoluciones_alegra, validar_resolucion_ante_alegra
from src.domain.resolucion_dian import (
    CargarResolucionAlegraResponse,
    GuardarResolucionDianRequest,
    ListaResolucionesAlegraResponse,
)
from src.infrastructure.db.models import Empresa, Factura, ResolucionDian

logger = logging.getLogger(__name__)


def _mapear_resolucion_alegra(r: dict) -> CargarResolucionAlegraResponse | None:
    """`prefix` es opcional segun la doc de Alegra (antes `r["prefix"]`
    lanzaba KeyError -> 500), y en produccion el NIT puede traer rangos sin
    `technicalKey` (ej. documento soporte), que no sirven para facturar -- se
    descartan en vez de tumbar toda la importacion."""
    if not r.get("technicalKey"):
        return None
    try:
        return CargarResolucionAlegraResponse(
            numero_resolucion=str(r["resolutionNumber"]),
            prefijo=r.get("prefix") or "",
            rango_minimo=r["minNumber"],
            rango_maximo=r["maxNumber"],
            fecha_inicio=r["startDate"],
            fecha_fin=r["endDate"],
            technical_key=r["technicalKey"],
        )
    except (KeyError, ValueError) as exc:
        logger.warning("Resolucion de Alegra con formato inesperado, se omite: %s (%s)", r, exc)
        return None


def _sin_resolucion(caja_id: uuid.UUID | None) -> str:
    if caja_id is None:
        return "Esta empresa no tiene una Resolucion DIAN configurada."
    return "La caja no tiene una resolución DIAN configurada."


class ResolucionDianService:
    """Resolucion de numeracion DIAN del tenant: una para la oficina y una
    por cada caja de Punto de venta (`caja_id`; sin el, la de la oficina). El
    consecutivo interno lo calcula y controla IngeFact, nunca el tenant."""

    def __init__(self, db: Session, alegra_client: AlegraClient | None = None):
        self.db = db
        self._alegra_client = alegra_client or AlegraClient()

    @staticmethod
    def _condiciones(empresa_id: uuid.UUID, caja_id: uuid.UUID | None) -> tuple:
        de_la_caja = ResolucionDian.caja_id.is_(None) if caja_id is None else ResolucionDian.caja_id == caja_id
        return ResolucionDian.empresa_id == empresa_id, de_la_caja

    def obtener(self, empresa_id: uuid.UUID, caja_id: uuid.UUID | None = None) -> ResolucionDian | None:
        return self.db.execute(
            select(ResolucionDian).where(*self._condiciones(empresa_id, caja_id))
        ).scalar_one_or_none()

    def obtener_o_404(self, empresa_id: uuid.UUID, caja_id: uuid.UUID | None = None) -> ResolucionDian:
        resolucion = self.obtener(empresa_id, caja_id)
        if resolucion is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, _sin_resolucion(caja_id))
        return resolucion

    def _verificar_prefijo_libre(self, empresa_id: uuid.UUID, caja_id: uuid.UUID | None, prefijo: str) -> None:
        """Dos resoluciones de la misma empresa con el mismo prefijo podrian
        repetir numeros: cada caja necesita el suyo."""
        propia = self.obtener(empresa_id, caja_id)
        prefijos = self.db.execute(
            select(ResolucionDian.id).where(ResolucionDian.empresa_id == empresa_id, ResolucionDian.prefijo == prefijo)
        ).scalars()
        if any(propia is None or id_ != propia.id for id_ in prefijos):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"El prefijo {prefijo} ya lo usa otra resolución de tu empresa. "
                "La oficina y cada caja necesitan una resolución con su propio prefijo.",
            )

    def guardar(
        self, empresa_id: uuid.UUID, data: GuardarResolucionDianRequest, caja_id: uuid.UUID | None = None
    ) -> ResolucionDian:
        """Upsert. El consecutivo se resetea a rango_minimo mientras no se
        haya incrementado todavia (consecutivo_actual == rango_minimo) --
        una vez `incrementar_consecutivo` avanzo el contador (Sprint 8,
        emision de facturas), ya no se toca solo en cada guardado, y
        rango_minimo queda bloqueado para edicion MIENTRAS la resolucion
        todavia tenga numeros disponibles (consecutivo_actual < rango_maximo).

        Una vez que el rango se agota, la DIAN exige cargar una resolucion
        nueva (otro numero_resolucion/prefijo/rango) -- cada factura ya
        emitida guarda su propio numero_completo/consecutivo (ver
        Factura.numero_completo), asi que reemplazar esta fila no corrompe
        la numeracion historica y se permite el cambio de rango (hallazgo
        2026-09-22: el bloqueo incondicional le impedia al tenant cargar la
        resolucion de renovacion cuando la anterior se agotaba).

        El tenant puede fijar `consecutivo_actual` a mano (caso real:
        resolucion que ya tenia documentos emitidos fuera de IngeFact antes
        de cargarla, ej. via "Cargar desde Alegra") -- una vez IngeFact ya
        incremento el contador emitiendo sus propios documentos dentro del
        rango vigente, no se permite retroceder (evita repetir numeracion ya
        usada), pero si avanzarlo."""
        self._verificar_prefijo_libre(empresa_id, caja_id, data.prefijo)
        resolucion = self.obtener(empresa_id, caja_id)
        existia = resolucion is not None
        if resolucion is None:
            resolucion = ResolucionDian(empresa_id=empresa_id, caja_id=caja_id)
            consecutivo_iniciado = False
            agotada = False
        else:
            consecutivo_iniciado = resolucion.consecutivo_actual > resolucion.rango_minimo
            # consecutivo_actual es el PROXIMO numero a usar (ver
            # incrementar_consecutivo) -- si es igual a rango_maximo todavia
            # queda ese ultimo numero disponible, solo esta agotada cuando
            # ya lo supera.
            agotada = resolucion.consecutivo_actual > resolucion.rango_maximo

        cambia_rango = existia and data.rango_minimo != resolucion.rango_minimo

        if consecutivo_iniciado and not agotada and cambia_rango:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "No se puede modificar el rango minimo: la resolucion actual "
                "todavia tiene numeros disponibles. Solo se puede cargar una "
                "resolucion nueva cuando la vigente se agota.",
            )

        if consecutivo_iniciado and not cambia_rango and data.consecutivo_actual is not None:
            if data.consecutivo_actual < resolucion.consecutivo_actual:
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    "No se puede retroceder el consecutivo actual: ya se emitieron documentos con esta numeracion.",
                )

        if existia and data.prefijo != resolucion.prefijo:
            self._exigir_nada_por_enviar(caja_id)

        resolucion.numero_resolucion = data.numero_resolucion
        resolucion.prefijo = data.prefijo
        resolucion.rango_minimo = data.rango_minimo
        resolucion.rango_maximo = data.rango_maximo
        resolucion.fecha_inicio = data.fecha_inicio
        resolucion.fecha_fin = data.fecha_fin
        resolucion.technical_key = data.technical_key
        if data.consecutivo_actual is not None:
            resolucion.consecutivo_actual = data.consecutivo_actual
        elif not consecutivo_iniciado or cambia_rango:
            resolucion.consecutivo_actual = data.rango_minimo
        resolucion.estado_validacion = "pendiente"
        resolucion.mensaje_validacion = None

        self.db.add(resolucion)
        self.db.commit()
        self.db.refresh(resolucion)
        return resolucion

    def _exigir_nada_por_enviar(self, caja_id: uuid.UUID | None) -> None:
        """Lo vendido en la caja que aun no sale a la DIAN ya tiene numero con
        el prefijo de antes."""
        if caja_id is None:
            return
        por_enviar = self.db.execute(
            select(func.count()).select_from(Factura).where(Factura.caja_id == caja_id, Factura.estado == "pendiente")
        ).scalar_one()
        if por_enviar:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "La caja tiene facturas por enviar a la DIAN con el prefijo actual. Cámbialo cuando terminen de salir.",
            )

    def cargar_desde_alegra(self, empresa_id: uuid.UUID) -> ListaResolucionesAlegraResponse:
        """GET /resolutions/{nit} (solo produccion) -- trae TODAS las
        resoluciones que Alegra tiene registradas para el NIT del tenant
        (puede haber mas de una: la agotada/vencida y la de renovacion).
        Alegra no expone ningun campo de estado ni orden documentado (ver
        docstring de ListaResolucionesAlegraResponse), asi que no se adivina
        cual es la vigente -- se devuelven todas para que el tenant elija.
        No persiste nada; el tenant confirma con "Guardar Cambios" (mismo
        patron que "Consultar DIAN" en Clientes)."""
        empresa = self.db.get(Empresa, empresa_id)
        crudas = consultar_resoluciones_alegra(self._alegra_client, empresa.numero_identificacion)

        resoluciones = [r for r in (_mapear_resolucion_alegra(r) for r in crudas) if r]
        if not resoluciones:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                "No encontramos resoluciones de facturacion DIAN registradas para tu empresa. "
                "Revisa que la hayas tramitado ante la DIAN.",
            )

        return ListaResolucionesAlegraResponse(resoluciones=resoluciones)

    def validar_ante_alegra(self, empresa_id: uuid.UUID, caja_id: uuid.UUID | None = None) -> ResolucionDian:
        resolucion = self.obtener_o_404(empresa_id, caja_id)
        empresa = self.db.get(Empresa, empresa_id)

        validar_resolucion_ante_alegra(
            resolucion, self._alegra_client, empresa.numero_identificacion, con_technical_key=True
        )
        self.db.add(resolucion)
        self.db.commit()
        self.db.refresh(resolucion)
        return resolucion

    def incrementar_consecutivo(self, empresa_id: uuid.UUID, caja_id: uuid.UUID | None = None) -> int:
        """El siguiente numero, confirmado de inmediato: se pide justo antes de
        llamar a Alegra y otro envio no lo puede repetir."""
        consecutivo = self.tomar_consecutivo(empresa_id, caja_id)
        self.db.commit()
        return consecutivo

    def tomar_consecutivo(self, empresa_id: uuid.UUID, caja_id: uuid.UUID | None = None) -> int:
        """No hace commit: si lo que se esta guardando falla, el numero no se
        pierde.

        UPDATE atomico de una sola sentencia -- Postgres serializa las
        filas en conflicto sin necesidad de un SELECT ... FOR UPDATE
        explicito. Pensado para que Sprint 8 (emision de facturas) solo
        tenga que llamarlo; no se expone por ruta todavia porque no hay
        nada que lo dispare en este sprint.

        `consecutivo_actual` en la fila representa el PROXIMO numero a usar
        (arranca en rango_minimo, ver guardar()) -- el UPDATE lo deja listo
        para la siguiente llamada (+1) pero RETURNING devuelve el valor
        anterior (el que se le asigna al documento actual). Antes devolvia
        el valor ya incrementado, lo que se saltaba rango_minimo la primera
        vez que se emitia un documento (bug real reportado 2026-09-24). El
        WHERE usa <= (no <) porque con esta semantica todavia se puede usar
        el numero == rango_maximo (el ultimo valido del rango)."""
        resultado = self.db.execute(
            update(ResolucionDian)
            .where(
                *self._condiciones(empresa_id, caja_id),
                ResolucionDian.consecutivo_actual <= ResolucionDian.rango_maximo,
            )
            .values(consecutivo_actual=ResolucionDian.consecutivo_actual + 1)
            .returning(ResolucionDian.consecutivo_actual - 1)
        )
        fila = resultado.first()
        if fila is None:
            if self.obtener(empresa_id, caja_id) is None:
                raise HTTPException(status.HTTP_404_NOT_FOUND, _sin_resolucion(caja_id))
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Se agoto el rango de numeracion de la Resolucion DIAN configurada."
            )
        return fila[0]

    def revertir_consecutivo(
        self, empresa_id: uuid.UUID, consecutivo: int, caja_id: uuid.UUID | None = None
    ) -> bool:
        """Devuelve el numero obtenido con incrementar_consecutivo() cuando Alegra
        rechazo el envio con un 4xx (no creo ningun documento). Ver
        src/application/consecutivo.py para cuando es seguro y cuando no."""
        return revertir_consecutivo(
            self.db,
            ResolucionDian,
            consecutivo,
            *self._condiciones(empresa_id, caja_id),
            empresa_id=empresa_id,
            offset=1,
        )
