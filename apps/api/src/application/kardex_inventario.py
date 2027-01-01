"""Entradas y salidas de inventario. Es lo unico que cambia existencias,
lotes y costos.

Regla de costo: sale primero lo que entro primero, y cada salida guarda de
que lote salio (ConsumoLote). Lo que se vende sin existencias queda al ultimo
costo, como provisional, y la siguiente entrada le pone su costo real antes
de quedar disponible.

Siempre se cumple: existencia = lo que queda en los lotes - lo vendido sin
existencias. Nada aqui hace commit: el que llama confirma todo junto."""

import uuid
from collections.abc import Iterable
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.domain.cantidad import formatear_cantidad
from src.domain.inventario import CERO
from src.infrastructure.db.models import ConsumoLote, Existencia, LoteInventario, MovimientoInventario

CENTAVO = Decimal("0.01")


def _pesos(valor: Decimal) -> Decimal:
    return valor.quantize(CENTAVO, rounding=ROUND_HALF_UP)


def _pendiente(consumo: ConsumoLote) -> Decimal:
    return consumo.cantidad - consumo.devuelta


class KardexInventario:
    def __init__(self, db: Session):
        self.db = db

    def bloquear(self, empresa_id: uuid.UUID, producto_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, Existencia]:
        """Existencias activas de esos productos, bloqueadas hasta el commit y
        siempre en el mismo orden, para que dos ventas no se crucen."""
        filas = self.db.execute(
            select(Existencia)
            .where(
                Existencia.empresa_id == empresa_id,
                Existencia.producto_id.in_(sorted(set(producto_ids))),
                Existencia.activa,
            )
            .order_by(Existencia.producto_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).scalars()
        return {e.producto_id: e for e in filas}

    def entrada(
        self, existencia: Existencia, cantidad: Decimal, costo_unitario: Decimal, **datos
    ) -> MovimientoInventario:
        movimiento = self._movimiento(existencia, cantidad, _pesos(cantidad * costo_unitario), **datos)
        lote = LoteInventario(
            empresa_id=existencia.empresa_id,
            producto_id=existencia.producto_id,
            movimiento_id=movimiento.id,
            cantidad_inicial=cantidad,
            cantidad=CERO,
            costo_unitario=costo_unitario,
        )
        self.db.add(lote)
        self.db.flush()
        self._ubicar(lote, cantidad)
        existencia.ultimo_costo = costo_unitario
        self.db.flush()
        return movimiento

    def salida(
        self, existencia: Existencia, cantidad: Decimal, *, permite_negativo: bool = False, **datos
    ) -> MovimientoInventario:
        if not permite_negativo and cantidad > existencia.cantidad:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"Solo hay {formatear_cantidad(max(existencia.cantidad, CERO))} en existencia: "
                f"no puedes sacar {formatear_cantidad(cantidad)}.",
            )
        consumos = self._tomar_de_lotes(existencia, cantidad)
        costo = _pesos(sum((c.cantidad * c.costo_unitario for c in consumos), CERO))
        movimiento = self._movimiento(existencia, -cantidad, costo, **datos)
        for consumo in consumos:
            consumo.movimiento_id = movimiento.id
            self.db.add(consumo)
            # Uno por uno: `orden` tiene que seguir el orden en que salieron.
            self.db.flush()
        return movimiento

    def devolver(
        self, existencia: Existencia, venta: MovimientoInventario, cantidad: Decimal, **datos
    ) -> MovimientoInventario:
        """Regresa unidades de una venta a su mismo lote y costo. Vuelve
        primero lo ultimo que salio."""
        consumos = self.db.execute(
            select(ConsumoLote).where(ConsumoLote.movimiento_id == venta.id).order_by(ConsumoLote.orden.desc())
        ).scalars()
        falta, costo = cantidad, CERO
        regresos: list[tuple[LoteInventario, Decimal]] = []
        for consumo in consumos:
            parte = min(falta, _pendiente(consumo))
            if parte <= 0:
                continue
            consumo.devuelta += parte
            costo += parte * consumo.costo_unitario
            falta -= parte
            # Sin lote: se vendio sin existencias, ya no hace falta que llegue.
            if consumo.lote_id is not None:
                regresos.append((consumo.lote, parte))
        if falta > 0:
            raise ValueError("Se devuelve más de lo que salió en la venta.")
        movimiento = self._movimiento(existencia, cantidad, _pesos(costo), **datos)
        for lote, parte in regresos:
            self._ubicar(lote, parte)
        self.db.flush()
        return movimiento

    def anular_entrada(self, existencia: Existencia, entrada: MovimientoInventario, **datos) -> MovimientoInventario:
        """Deshace una entrada como si nunca hubiera llegado. Lo que ya salio
        de ella toma el costo de otros lotes disponibles o, si no alcanzan,
        queda provisional hasta la siguiente entrada."""
        lote = self.db.execute(
            select(LoteInventario)
            .where(LoteInventario.movimiento_id == entrada.id)
            .execution_options(populate_existing=True)
        ).scalar_one()
        movimiento = self._movimiento(existencia, -lote.cantidad_inicial, entrada.costo_total, **datos)
        lote.cantidad = CERO
        lote.anulado = True
        self.db.flush()
        vigente = self.db.execute(
            select(LoteInventario.costo_unitario)
            .where(LoteInventario.producto_id == existencia.producto_id, LoteInventario.anulado.is_(False))
            .order_by(LoteInventario.orden.desc())
            .limit(1)
        ).scalar_one_or_none()
        if vigente is not None:
            existencia.ultimo_costo = vigente
        self._soltar(existencia, lote)
        return movimiento

    def _soltar(self, existencia: Existencia, lote: LoteInventario) -> None:
        consumos = self.db.execute(
            select(ConsumoLote)
            .where(ConsumoLote.lote_id == lote.id, ConsumoLote.cantidad > ConsumoLote.devuelta)
            .execution_options(populate_existing=True)
        ).scalars().all()
        for consumo in consumos:
            consumo.lote_id = None
            consumo.costo_unitario = existencia.ultimo_costo
        self.db.flush()
        for movimiento_id in {c.movimiento_id for c in consumos}:
            self._recalcular_costo(movimiento_id)
        disponibles = self.db.execute(
            select(LoteInventario)
            .where(LoteInventario.producto_id == existencia.producto_id, LoteInventario.cantidad > 0)
            .order_by(LoteInventario.orden)
            .execution_options(populate_existing=True)
        ).scalars().all()
        for disponible in disponibles:
            cantidad, disponible.cantidad = disponible.cantidad, CERO
            self._ubicar(disponible, cantidad)

    # --- Internos ------------------------------------------------------------

    def _movimiento(self, existencia: Existencia, cantidad: Decimal, costo: Decimal, **datos) -> MovimientoInventario:
        existencia.cantidad += cantidad
        movimiento = MovimientoInventario(
            empresa_id=existencia.empresa_id,
            producto_id=existencia.producto_id,
            cantidad=cantidad,
            saldo=existencia.cantidad,
            costo_total=costo,
            **datos,
        )
        self.db.add(movimiento)
        self.db.flush()
        return movimiento

    def _tomar_de_lotes(self, existencia: Existencia, cantidad: Decimal) -> list[ConsumoLote]:
        lotes = self.db.execute(
            select(LoteInventario)
            .where(LoteInventario.producto_id == existencia.producto_id, LoteInventario.cantidad > 0)
            .order_by(LoteInventario.orden)
            .execution_options(populate_existing=True)
        ).scalars()
        consumos, falta = [], cantidad
        for lote in lotes:
            if falta <= 0:
                break
            parte = min(falta, lote.cantidad)
            lote.cantidad -= parte
            falta -= parte
            consumos.append(self._consumo(existencia, parte, lote.costo_unitario, lote.id))
        if falta > 0:
            consumos.append(self._consumo(existencia, falta, existencia.ultimo_costo, None))
        return consumos

    @staticmethod
    def _consumo(existencia: Existencia, cantidad: Decimal, costo: Decimal, lote_id) -> ConsumoLote:
        return ConsumoLote(
            producto_id=existencia.producto_id, cantidad=cantidad, devuelta=CERO, costo_unitario=costo, lote_id=lote_id
        )

    def _ubicar(self, lote: LoteInventario, cantidad: Decimal) -> None:
        """Lo que llega cubre primero lo vendido sin existencias, desde la
        venta mas antigua; el resto queda disponible en el lote."""
        pendientes = self.db.execute(
            select(ConsumoLote)
            .where(
                ConsumoLote.producto_id == lote.producto_id,
                ConsumoLote.lote_id.is_(None),
                ConsumoLote.cantidad > ConsumoLote.devuelta,
            )
            .order_by(ConsumoLote.orden)
        ).scalars()
        corregidos: set[uuid.UUID] = set()
        for consumo in pendientes:
            if cantidad <= 0:
                break
            parte = min(cantidad, _pendiente(consumo))
            self._asignar(consumo, lote, parte)
            corregidos.add(consumo.movimiento_id)
            cantidad -= parte
        lote.cantidad += cantidad
        self.db.flush()
        for movimiento_id in corregidos:
            self._recalcular_costo(movimiento_id)

    def _asignar(self, consumo: ConsumoLote, lote: LoteInventario, parte: Decimal) -> None:
        if parte == consumo.cantidad:
            consumo.lote_id = lote.id
            consumo.costo_unitario = lote.costo_unitario
            return
        consumo.cantidad -= parte
        self.db.add(
            ConsumoLote(
                producto_id=consumo.producto_id,
                movimiento_id=consumo.movimiento_id,
                lote_id=lote.id,
                cantidad=parte,
                devuelta=CERO,
                costo_unitario=lote.costo_unitario,
            )
        )

    def _recalcular_costo(self, movimiento_id: uuid.UUID) -> None:
        consumos = self.db.execute(select(ConsumoLote).where(ConsumoLote.movimiento_id == movimiento_id)).scalars()
        movimiento = self.db.get(MovimientoInventario, movimiento_id)
        movimiento.costo_total = _pesos(sum((c.cantidad * c.costo_unitario for c in consumos), CERO))
