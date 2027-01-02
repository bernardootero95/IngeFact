"""Lo que las facturas y las notas credito le hacen al inventario.

Una factura descuenta cuando la DIAN la acepta; una nota credito por
devolucion o anulacion regresa las unidades. Se llama desde los mismos sitios
que aplican el estado legal (el envio y la reconciliacion, que tambien usa el
webhook), en la misma transaccion. Es idempotente: cada linea mueve las
existencias una sola vez.

En la caja es distinto: la mercancia sale al vender, sin esperar a la DIAN.

Un problema de inventario nunca impide guardar lo que respondio la DIAN: se
registra en el log y completar_pendientes lo vuelve a intentar."""

import logging
import uuid
from collections import defaultdict
from collections.abc import Callable, Iterable
from datetime import datetime
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from src.application.kardex_inventario import KardexInventario
from src.application.suscripcion_service import motivo_plan_no_vigente
from src.domain.cantidad import DECIMALES_CANTIDAD, formatear_cantidad
from src.domain.inventario import (
    CERO,
    MOTIVOS_NOTA_QUE_DEVUELVEN,
    TIPO_DEVOLUCION,
    TIPO_VENTA,
    FaltanteResponse,
    FaltantesResponse,
)
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import (
    Empresa,
    Existencia,
    Factura,
    FacturaLinea,
    MovimientoInventario,
    NotaCredito,
    NotaCreditoLinea,
    Producto,
    Venta,
)

logger = logging.getLogger(__name__)

ESTADOS_FACTURA_ACEPTADA = ("aceptada", "anulada")
MAX_PENDIENTES_POR_VUELTA = 200


def _decimal(valor) -> Decimal:
    return round(Decimal(str(valor)), DECIMALES_CANTIDAD)


def _momento(factura: Factura) -> datetime | None:
    """Cuando salio la mercancia."""
    return factura.creado if factura.caja_id is not None else factura.fecha_envio


class InventarioDocumentos:
    def __init__(self, db: Session):
        self.db = db
        self.kardex = KardexInventario(db)

    # --- Antes de enviar -----------------------------------------------------

    def faltantes(
        self, empresa: Empresa, lineas: Iterable, factura_id: uuid.UUID | None = None
    ) -> FaltantesResponse:
        """`lineas`: lo que se quiere vender (producto_id y cantidad), este o
        no guardado. `factura_id`: la factura a la que pertenecen."""
        pedidas: dict[uuid.UUID, Decimal] = defaultdict(lambda: CERO)
        for linea in lineas:
            pedidas[linea.producto_id] += _decimal(linea.cantidad)
        filas = self.db.execute(
            select(Existencia, Producto.nombre)
            .join(Producto, Producto.id == Existencia.producto_id)
            .where(Existencia.empresa_id == empresa.id, Existencia.activa, Existencia.producto_id.in_(list(pedidas)))
            .order_by(Producto.nombre)
        ).all()
        en_camino = self._en_camino(empresa.id, factura_id, [e.producto_id for e, _ in filas])
        faltantes = []
        for e, nombre in filas:
            disponible = e.cantidad - en_camino.get(e.producto_id, CERO)
            if pedidas[e.producto_id] > disponible:
                faltantes.append(
                    FaltanteResponse(
                        producto_id=e.producto_id,
                        nombre=nombre,
                        pedida=float(pedidas[e.producto_id]),
                        disponible=float(max(disponible, CERO)),
                    )
                )
        return FaltantesResponse(faltantes=faltantes, bloquea=bool(faltantes) and self._bloquea(empresa))

    def exigir_existencias(self, empresa: Empresa, factura: Factura) -> None:
        self.exigir(empresa, factura.lineas, factura.id)

    def exigir(self, empresa: Empresa, lineas: Iterable, factura_id: uuid.UUID | None = None) -> None:
        resultado = self.faltantes(empresa, lineas, factura_id)
        if not resultado.bloquea:
            return
        detalle = "; ".join(
            f"{f.nombre}: pides {formatear_cantidad(f.pedida)} y hay {formatear_cantidad(f.disponible)}"
            for f in resultado.faltantes
        )
        raise HTTPException(status.HTTP_409_CONFLICT, f"No hay existencias suficientes. {detalle}.")

    def _bloquea(self, empresa: Empresa) -> bool:
        """Con Punto de venta vencido solo se avisa: la empresa ya no puede
        registrar entradas y se quedaria sin poder facturar."""
        return (
            not empresa.vender_sin_existencias
            and motivo_plan_no_vigente(self.db, empresa.id, PRODUCTO_PUNTO_VENTA) is None
        )

    def _en_camino(self, empresa_id, factura_id, producto_ids) -> dict[uuid.UUID, Decimal]:
        """Lo de otras facturas ya enviadas que esperan respuesta de la DIAN."""
        if not producto_ids:
            return {}
        query = (
            select(FacturaLinea.producto_id, func.sum(FacturaLinea.cantidad))
            .join(Factura, Factura.id == FacturaLinea.factura_id)
            .join(Existencia, Existencia.producto_id == FacturaLinea.producto_id)
            .where(
                Factura.empresa_id == empresa_id,
                Factura.estado == "enviada",
                # Lo de la caja ya se desconto al vender.
                Factura.caja_id.is_(None),
                Factura.eliminado.is_(None),
                Factura.fecha_envio >= Existencia.desde,
                FacturaLinea.producto_id.in_(producto_ids),
            )
            .group_by(FacturaLinea.producto_id)
        )
        if factura_id:
            query = query.where(Factura.id != factura_id)
        return dict(self.db.execute(query).all())

    # --- Al vender en la caja ------------------------------------------------

    def descontar_factura_de_caja(self, factura: Factura) -> None:
        """A diferencia de lo demas, si falla no se vende."""
        self._descontar(factura)

    def descontar_remision(self, venta: Venta) -> None:
        existencias = self.kardex.bloquear(venta.empresa_id, (li.producto_id for li in venta.lineas))
        for linea in venta.lineas:
            existencia = existencias.get(linea.producto_id)
            if existencia is not None:
                self.kardex.salida(
                    existencia, _decimal(linea.cantidad), permite_negativo=True, tipo=TIPO_VENTA, venta_id=venta.id,
                    venta_linea_id=linea.id,
                )

    # --- Cuando la DIAN acepta -----------------------------------------------

    def al_aceptar_factura(self, factura: Factura) -> None:
        if factura.estado in ESTADOS_FACTURA_ACEPTADA:
            self._sin_romper("factura", factura.id, lambda: self._descontar(factura))

    def al_aceptar_nota(self, nota: NotaCredito) -> None:
        if nota.estado == "aceptada" and nota.motivo_codigo in MOTIVOS_NOTA_QUE_DEVUELVEN:
            self._sin_romper("nota credito", nota.id, lambda: self._regresar(nota))

    def _sin_romper(self, tipo: str, documento_id: uuid.UUID, operacion: Callable[[], None]) -> None:
        # Lo del documento se escribe antes: si falla algo suyo no es un
        # problema de inventario y no se debe ocultar.
        self.db.flush()
        try:
            with self.db.begin_nested():
                operacion()
        except Exception:  # noqa: BLE001 -- ver el docstring del modulo.
            logger.exception("No se pudo mover el inventario de la %s %s", tipo, documento_id)

    def _descontar(self, factura: Factura) -> None:
        existencias = self.kardex.bloquear(factura.empresa_id, (li.producto_id for li in factura.lineas))
        self._descontar_lineas(factura, existencias)

    def _descontar_lineas(self, factura: Factura, existencias: dict[uuid.UUID, Existencia]) -> None:
        if not existencias:
            return
        # Se mira con las existencias ya bloqueadas: el webhook y el envio
        # pueden llegar a la vez.
        ya_movidas = self._ventas_de(factura)
        for linea in factura.lineas:
            existencia = existencias.get(linea.producto_id)
            if existencia is None or linea.id in ya_movidas:
                continue
            # Se envio antes de empezar a contar: esa mercancia ya no estaba.
            salio = _momento(factura)
            if salio is not None and salio < existencia.desde:
                continue
            self.kardex.salida(
                existencia,
                _decimal(linea.cantidad),
                permite_negativo=True,
                tipo=TIPO_VENTA,
                factura_id=factura.id,
                factura_linea_id=linea.id,
            )

    def _ventas_de(self, factura: Factura) -> dict[uuid.UUID, MovimientoInventario]:
        movimientos = self.db.execute(
            select(MovimientoInventario).where(
                MovimientoInventario.factura_id == factura.id, MovimientoInventario.tipo == TIPO_VENTA
            )
        ).scalars()
        return {m.factura_linea_id: m for m in movimientos}

    def _regresar(self, nota: NotaCredito) -> None:
        factura = nota.factura
        producto_por_linea = {li.id: li.producto_id for li in factura.lineas}
        existencias = self.kardex.bloquear(factura.empresa_id, producto_por_linea.values())
        if not existencias:
            return
        # Por si el descuento de la factura habia quedado pendiente.
        self._descontar_lineas(factura, existencias)
        ventas = self._ventas_de(factura)
        ya_movidas = set(
            self.db.execute(
                select(MovimientoInventario.nota_credito_linea_id).where(
                    MovimientoInventario.nota_credito_id == nota.id
                )
            ).scalars()
        )
        for linea in nota.lineas:
            existencia = existencias.get(producto_por_linea.get(linea.factura_linea_id))
            if existencia is None or linea.id in ya_movidas:
                continue
            if nota.fecha_envio is not None and nota.fecha_envio < existencia.desde:
                continue
            datos = {
                "tipo": TIPO_DEVOLUCION,
                "factura_id": factura.id,
                "factura_linea_id": linea.factura_linea_id,
                "nota_credito_id": nota.id,
                "nota_credito_linea_id": linea.id,
            }
            cantidad = _decimal(linea.cantidad)
            venta = ventas.get(linea.factura_linea_id)
            if venta is not None:
                self.kardex.devolver(existencia, venta, cantidad, **datos)
            else:
                # Se vendio antes de llevar inventario: no se sabe de que
                # entrada salio, vuelve al ultimo costo conocido.
                self.kardex.entrada(existencia, cantidad, existencia.ultimo_costo, **datos)

    # --- Recuperacion --------------------------------------------------------

    def completar_pendientes(self, empresa_id: uuid.UUID | None = None) -> None:
        """Vuelve a intentar los documentos aceptados que no movieron el
        inventario. Primero las facturas: una nota regresa lo que salio."""
        for factura in self._facturas_pendientes(empresa_id):
            self.al_aceptar_factura(factura)
            self.db.commit()
        for nota in self._notas_pendientes(empresa_id):
            self.al_aceptar_nota(nota)
            self.db.commit()

    def _facturas_pendientes(self, empresa_id: uuid.UUID | None) -> list[Factura]:
        ids = (
            select(FacturaLinea.factura_id)
            .join(Factura, Factura.id == FacturaLinea.factura_id)
            .join(Existencia, Existencia.producto_id == FacturaLinea.producto_id)
            .outerjoin(
                MovimientoInventario,
                (MovimientoInventario.factura_linea_id == FacturaLinea.id)
                & (MovimientoInventario.tipo == TIPO_VENTA),
            )
            .where(
                Existencia.activa,
                Factura.estado.in_(ESTADOS_FACTURA_ACEPTADA),
                Factura.eliminado.is_(None),
                case((Factura.caja_id.is_not(None), Factura.creado), else_=Factura.fecha_envio) >= Existencia.desde,
                MovimientoInventario.id.is_(None),
            )
        )
        if empresa_id:
            ids = ids.where(Factura.empresa_id == empresa_id)
        return self._por_orden(Factura, ids)

    def _notas_pendientes(self, empresa_id: uuid.UUID | None) -> list[NotaCredito]:
        ids = (
            select(NotaCreditoLinea.nota_credito_id)
            .join(NotaCredito, NotaCredito.id == NotaCreditoLinea.nota_credito_id)
            .join(FacturaLinea, FacturaLinea.id == NotaCreditoLinea.factura_linea_id)
            .join(Existencia, Existencia.producto_id == FacturaLinea.producto_id)
            .outerjoin(MovimientoInventario, MovimientoInventario.nota_credito_linea_id == NotaCreditoLinea.id)
            .where(
                Existencia.activa,
                NotaCredito.estado == "aceptada",
                NotaCredito.motivo_codigo.in_(MOTIVOS_NOTA_QUE_DEVUELVEN),
                NotaCredito.eliminado.is_(None),
                NotaCredito.fecha_envio >= Existencia.desde,
                MovimientoInventario.id.is_(None),
            )
        )
        if empresa_id:
            ids = ids.where(NotaCredito.empresa_id == empresa_id)
        return self._por_orden(NotaCredito, ids)

    def _por_orden(self, modelo, ids) -> list:
        return list(
            self.db.execute(
                select(modelo).where(modelo.id.in_(ids)).order_by(modelo.fecha_envio).limit(MAX_PENDIENTES_POR_VUELTA)
            ).scalars()
        )
