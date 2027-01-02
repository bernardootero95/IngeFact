import uuid
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from src.application.caja_service import CajaService
from src.application.credito_facturas import formatear_pesos
from src.application.suscripcion_service import verificar_plan_vigente
from src.core.tiempo import ZONA_HORARIA_COLOMBIA, ahora_colombia, hoy_colombia
from src.domain.caja import (
    CERO,
    MEDIO_EFECTIVO,
    AbrirTurnoRequest,
    CerrarTurnoRequest,
    MedioDelTurno,
    MovimientoCajaRequest,
    MovimientoCajaResponse,
    TotalesPorTipo,
    TurnoListItemResponse,
    TurnoResponse,
    TurnosResponse,
)
from src.domain.medio_pago import MEDIOS_PAGO
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import MovimientoCaja, Turno, Venta, VentaPago

POR_PAGINA = 30


def _diferencia(turno: Turno) -> Decimal | None:
    return None if turno.cerrado is None else turno.efectivo_contado - turno.efectivo_esperado


class TurnoService:
    """Abrir la caja, lo que entra y sale de ella, y cerrarla contando."""

    def __init__(self, db: Session):
        self.db = db

    # --- Consulta ------------------------------------------------------------

    def abierto(self, empresa_id: uuid.UUID, caja_id: uuid.UUID, *, bloquear: bool = False) -> Turno | None:
        """`bloquear`: hasta el commit nadie mas vende, saca dinero ni cierra."""
        query = select(Turno).where(
            Turno.empresa_id == empresa_id, Turno.caja_id == caja_id, Turno.cerrado.is_(None)
        )
        if bloquear:
            query = query.with_for_update().execution_options(populate_existing=True)
        return self.db.execute(query).scalar_one_or_none()

    def exigir_abierto(self, empresa_id: uuid.UUID) -> Turno:
        """El turno de la caja, bloqueado."""
        caja = CajaService(self.db).principal(empresa_id)
        turno = self.abierto(empresa_id, caja.id, bloquear=True)
        if turno is None:
            raise HTTPException(status.HTTP_409_CONFLICT, "La caja está cerrada. Abre el turno para continuar.")
        return turno

    def listar(self, empresa_id: uuid.UUID, pagina: int = 1) -> TurnosResponse:
        donde = Turno.empresa_id == empresa_id
        turnos = self.db.execute(
            select(Turno)
            .where(donde)
            .options(selectinload(Turno.usuario))
            .order_by(Turno.abierto.desc(), Turno.id)
            .offset((pagina - 1) * POR_PAGINA)
            .limit(POR_PAGINA)
        ).scalars()
        return TurnosResponse(
            items=[
                TurnoListItemResponse(
                    id=t.id, abierto=t.abierto, cerrado=t.cerrado, abierto_por=t.usuario.nombre if t.usuario else None,
                    diferencia=_diferencia(t),
                )
                for t in turnos
            ],
            total=self.db.execute(select(func.count()).select_from(Turno).where(donde)).scalar_one(),
            pagina=pagina,
            por_pagina=POR_PAGINA,
        )

    def obtener(self, empresa_id: uuid.UUID, turno_id: uuid.UUID) -> TurnoResponse:
        turno = self.db.execute(
            select(Turno).where(Turno.id == turno_id, Turno.empresa_id == empresa_id)
        ).scalar_one_or_none()
        if turno is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Turno no encontrado.")
        return self.resumen(turno)

    def resumen(self, turno: Turno) -> TurnoResponse:
        por_tipo = {
            tipo: (cantidad, total, credito)
            for tipo, cantidad, total, credito in self.db.execute(
                select(Venta.tipo, func.count(), func.sum(Venta.total), func.sum(Venta.a_credito))
                .where(Venta.turno_id == turno.id)
                .group_by(Venta.tipo)
            )
        }
        facturas, remisiones = (por_tipo.get(tipo, (0, CERO, CERO)) for tipo in ("factura", "remision"))
        medios = self._por_medio(turno)
        movimientos = self._movimientos(turno)
        entradas, salidas = self._sumas(movimientos)
        esperado = (
            turno.efectivo_esperado
            if turno.cerrado is not None
            else turno.base + medios.get(MEDIO_EFECTIVO, CERO) + entradas - salidas
        )
        return TurnoResponse(
            id=turno.id,
            caja_id=turno.caja_id,
            caja=turno.caja.nombre,
            abierto=turno.abierto,
            abierto_por=turno.usuario.nombre if turno.usuario else None,
            base=turno.base,
            cerrado=turno.cerrado,
            cerrado_por=turno.cerrado_por.nombre if turno.cerrado_por else None,
            de_otro_dia=turno.cerrado is None
            and turno.abierto.astimezone(ZONA_HORARIA_COLOMBIA).date() < hoy_colombia(),
            facturas=TotalesPorTipo(cantidad=facturas[0], total=facturas[1]),
            remisiones=TotalesPorTipo(cantidad=remisiones[0], total=remisiones[1]),
            total_ventas=facturas[1] + remisiones[1],
            a_credito=facturas[2] + remisiones[2],
            medios=[
                MedioDelTurno(medio=m, nombre=medio.nombre, valor=medios[m])
                for m, medio in MEDIOS_PAGO.items()
                if m in medios
            ],
            entradas=entradas,
            salidas=salidas,
            efectivo_esperado=esperado,
            contado=turno.efectivo_contado,
            diferencia=_diferencia(turno),
            nota_cierre=turno.nota_cierre,
            movimientos=[
                MovimientoCajaResponse(
                    id=m.id, tipo=m.tipo, valor=m.valor, motivo=m.motivo, usuario=m.usuario.nombre if m.usuario else None,
                    creado=m.creado,
                )
                for m in movimientos
            ],
        )

    # --- Cambios -------------------------------------------------------------

    def abrir(self, empresa_id: uuid.UUID, data: AbrirTurnoRequest, usuario_id: uuid.UUID) -> TurnoResponse:
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        caja = CajaService(self.db).principal(empresa_id)
        ya_abierto = HTTPException(status.HTTP_409_CONFLICT, "La caja ya tiene un turno abierto.")
        if self.abierto(empresa_id, caja.id) is not None:
            raise ya_abierto
        turno = Turno(empresa_id=empresa_id, caja_id=caja.id, usuario_id=usuario_id, base=data.base)
        self.db.add(turno)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise ya_abierto from exc
        return self.resumen(turno)

    def registrar_movimiento(
        self, empresa_id: uuid.UUID, data: MovimientoCajaRequest, usuario_id: uuid.UUID
    ) -> TurnoResponse:
        turno = self.exigir_abierto(empresa_id)
        existente = self.db.get(MovimientoCaja, data.id)
        if existente is not None:
            if existente.turno_id != turno.id:
                raise HTTPException(status.HTTP_409_CONFLICT, "No se pudo registrar. Inténtalo de nuevo.")
            return self.resumen(turno)
        if data.tipo == "salida" and data.valor > (hay := self._efectivo(turno)):
            raise HTTPException(
                status.HTTP_409_CONFLICT, f"En la caja hay {formatear_pesos(hay)} en efectivo: no puedes sacar más."
            )
        self.db.add(
            MovimientoCaja(empresa_id=empresa_id, turno_id=turno.id, usuario_id=usuario_id, **data.model_dump())
        )
        self.db.commit()
        return self.resumen(turno)

    def cerrar(self, empresa_id: uuid.UUID, data: CerrarTurnoRequest, usuario_id: uuid.UUID) -> TurnoResponse:
        """Con el plan vencido tambien se puede: no se queda una caja sin contar."""
        turno = self.exigir_abierto(empresa_id)
        turno.efectivo_esperado = self._efectivo(turno)
        turno.efectivo_contado = data.contado
        turno.nota_cierre = data.nota
        turno.cerrado = ahora_colombia()
        turno.cerrado_por_id = usuario_id
        self.db.commit()
        return self.resumen(turno)

    # --- Internos ------------------------------------------------------------

    def _por_medio(self, turno: Turno) -> dict[str, Decimal]:
        return dict(
            self.db.execute(
                select(VentaPago.medio, func.sum(VentaPago.valor))
                .join(Venta, Venta.id == VentaPago.venta_id)
                .where(Venta.turno_id == turno.id)
                .group_by(VentaPago.medio)
            ).all()
        )

    def _movimientos(self, turno: Turno) -> list[MovimientoCaja]:
        return list(
            self.db.execute(
                select(MovimientoCaja)
                .where(MovimientoCaja.turno_id == turno.id)
                .options(selectinload(MovimientoCaja.usuario))
                .order_by(MovimientoCaja.creado, MovimientoCaja.id)
            ).scalars()
        )

    @staticmethod
    def _sumas(movimientos: list[MovimientoCaja]) -> tuple[Decimal, Decimal]:
        entradas, salidas = (
            sum((m.valor for m in movimientos if m.tipo == tipo), CERO) for tipo in ("entrada", "salida")
        )
        return entradas, salidas

    def _efectivo(self, turno: Turno) -> Decimal:
        entradas, salidas = self._sumas(self._movimientos(turno))
        return turno.base + self._por_medio(turno).get(MEDIO_EFECTIVO, CERO) + entradas - salidas
