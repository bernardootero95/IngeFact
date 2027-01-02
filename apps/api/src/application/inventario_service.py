import uuid
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from src.application.inventario_documentos import InventarioDocumentos
from src.application.kardex_inventario import KardexInventario
from src.application.producto_service import ProductoService
from src.application.suscripcion_service import obtener_suscripcion_activa, verificar_plan_vigente
from src.core.tiempo import ahora_colombia
from src.domain.inventario import (
    CERO,
    MOTIVO_CONTEO,
    MOTIVO_ENTRADA,
    MOTIVO_LABELS,
    MOTIVO_REINICIO,
    TIPO_AJUSTE,
    TIPO_INICIAL,
    TIPO_LABELS,
    AjusteInventarioRequest,
    ConfiguracionInventario,
    ConsultaFaltantesRequest,
    CostoDeSalida,
    DetalleExistenciaResponse,
    ExistenciaResponse,
    FaltantesResponse,
    IniciarExistenciaRequest,
    InventarioResponse,
    LoteResponse,
    MovimientoResponse,
    MovimientosResponse,
    ResumenInventario,
    nivel_existencia,
)
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import (
    ConsumoLote,
    Empresa,
    Existencia,
    LoteInventario,
    MovimientoInventario,
    Producto,
)

POR_PAGINA = 50

_agotado = Existencia.cantidad <= 0
_baja = and_(Existencia.cantidad > 0, Existencia.minima.is_not(None), Existencia.cantidad <= Existencia.minima)


def exigir_punto_venta(db: Session, empresa_id: uuid.UUID) -> None:
    """El inventario es del paquete de Punto de venta. Vencido, se puede
    seguir consultando."""
    if obtener_suscripcion_activa(db, empresa_id, PRODUCTO_PUNTO_VENTA) is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "El inventario viene con el paquete de Punto de venta.")


def descripcion_movimiento(movimiento: MovimientoInventario) -> str:
    return MOTIVO_LABELS.get(movimiento.motivo or "") or TIPO_LABELS[movimiento.tipo]


def numero_documento(movimiento: MovimientoInventario) -> str | None:
    if movimiento.compra:
        return movimiento.compra.numero or "Sin número"
    if movimiento.venta:
        return movimiento.venta.numero
    documento = movimiento.nota_credito or movimiento.factura
    return documento.numero_completo if documento else None


class InventarioService:
    """Consulta y ajustes del inventario de una empresa. Lo que cambia las
    existencias pasa por KardexInventario."""

    def __init__(self, db: Session):
        self.db = db
        self.kardex = KardexInventario(db)

    # --- Consulta ------------------------------------------------------------

    def listar(
        self, empresa_id: uuid.UUID, *, search: str | None = None, filtro: str = "todos", pagina: int = 1
    ) -> InventarioResponse:
        condiciones = self._condiciones(empresa_id, filtro)
        if search and search.strip():
            texto = f"%{search.strip()}%"
            condiciones.append(
                or_(Producto.nombre.ilike(texto), Producto.codigo.ilike(texto), Producto.codigo_barras.ilike(texto))
            )
        union = and_(Existencia.producto_id == Producto.id, Existencia.activa)
        total = self.db.execute(
            select(func.count()).select_from(Producto).outerjoin(Existencia, union).where(*condiciones)
        ).scalar_one()
        filas = self.db.execute(
            select(Producto, Existencia)
            .outerjoin(Existencia, union)
            .where(*condiciones)
            .order_by(func.lower(Producto.nombre), Producto.id)
            .offset((pagina - 1) * POR_PAGINA)
            .limit(POR_PAGINA)
        ).all()
        valores = self._valores([p.id for p, e in filas if e is not None])
        return InventarioResponse(
            items=[ExistenciaResponse(**self._datos(p, e, valores.get(p.id, CERO))) for p, e in filas],
            total=total,
            pagina=pagina,
            por_pagina=POR_PAGINA,
            resumen=self._resumen(empresa_id),
        )

    def detalle(self, empresa_id: uuid.UUID, producto_id: uuid.UUID) -> DetalleExistenciaResponse:
        producto = ProductoService(self.db).obtener(empresa_id, producto_id)
        existencia = self._existencia(producto.id)
        datos = self._datos(producto, existencia, self._valores([producto.id]).get(producto.id, CERO))
        if existencia is None:
            return DetalleExistenciaResponse(**datos, precio=float(producto.precio))
        pendientes = self.db.execute(
            select(func.coalesce(func.sum(ConsumoLote.cantidad - ConsumoLote.devuelta), 0)).where(
                ConsumoLote.producto_id == producto.id, ConsumoLote.lote_id.is_(None)
            )
        ).scalar_one()
        return DetalleExistenciaResponse(
            **datos,
            precio=float(producto.precio),
            desde=existencia.desde,
            pendientes=float(pendientes),
            lotes=self._lotes(producto.id),
        )

    def movimientos(self, empresa_id: uuid.UUID, producto_id: uuid.UUID, pagina: int = 1) -> MovimientosResponse:
        ProductoService(self.db).obtener(empresa_id, producto_id)
        condicion = MovimientoInventario.producto_id == producto_id
        total = self.db.execute(select(func.count()).select_from(MovimientoInventario).where(condicion)).scalar_one()
        filas = self.db.execute(
            select(MovimientoInventario)
            .where(condicion)
            .options(
                selectinload(MovimientoInventario.consumos).selectinload(ConsumoLote.lote),
                selectinload(MovimientoInventario.factura),
                selectinload(MovimientoInventario.nota_credito),
                selectinload(MovimientoInventario.compra),
                selectinload(MovimientoInventario.usuario),
            )
            .order_by(MovimientoInventario.orden.desc())
            .offset((pagina - 1) * POR_PAGINA)
            .limit(POR_PAGINA)
        ).scalars()
        return MovimientosResponse(
            items=[self._movimiento(m) for m in filas], total=total, pagina=pagina, por_pagina=POR_PAGINA
        )

    def faltantes(self, empresa_id: uuid.UUID, data: ConsultaFaltantesRequest) -> FaltantesResponse:
        empresa = self.db.get(Empresa, empresa_id)
        return InventarioDocumentos(self.db).faltantes(empresa, data.lineas, data.factura_id)

    # --- Cambios -------------------------------------------------------------

    def iniciar(
        self, empresa_id: uuid.UUID, producto_id: uuid.UUID, data: IniciarExistenciaRequest, usuario_id: uuid.UUID
    ) -> DetalleExistenciaResponse:
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        producto = ProductoService(self.db).obtener(empresa_id, producto_id)
        if producto.tipo != "bien":
            raise HTTPException(status.HTTP_409_CONFLICT, "Un servicio no maneja existencias.")
        self.iniciar_varios(empresa_id, [(producto.id, data)], usuario_id)
        self.db.commit()
        return self.detalle(empresa_id, producto_id)

    def iniciar_varios(
        self,
        empresa_id: uuid.UUID,
        productos: list[tuple[uuid.UUID, IniciarExistenciaRequest]],
        usuario_id: uuid.UUID,
    ) -> None:
        """Empieza a contar las existencias de esos productos (sin commit).
        Con el producto bloqueado, para que dos pestañas no lo inicien dos veces."""
        ids = sorted(producto_id for producto_id, _ in productos)
        self.db.execute(select(Producto.id).where(Producto.id.in_(ids)).order_by(Producto.id).with_for_update(key_share=True))
        anteriores = {
            e.producto_id: e
            for e in self.db.execute(
                select(Existencia)
                .where(Existencia.producto_id.in_(ids))
                .order_by(Existencia.producto_id)
                .with_for_update()
                .execution_options(populate_existing=True)
            ).scalars()
        }
        if any(e.activa for e in anteriores.values()):
            raise HTTPException(
                status.HTTP_409_CONFLICT, "Ya llevas las existencias de este producto. Usa un ajuste para corregirlas."
            )
        for producto_id, data in productos:
            existencia = anteriores.get(producto_id)
            if existencia is None:
                existencia = Existencia(producto_id=producto_id, empresa_id=empresa_id, cantidad=CERO)
                self.db.add(existencia)
            existencia.activa = True
            existencia.desde = ahora_colombia()
            existencia.minima = data.minima
            existencia.ultimo_costo = data.costo_unitario
            self.db.flush()
            self._dejar_en_cero(existencia, usuario_id)
            if data.cantidad > 0:
                self.kardex.entrada(
                    existencia, data.cantidad, data.costo_unitario, tipo=TIPO_INICIAL, usuario_id=usuario_id
                )

    def _dejar_en_cero(self, existencia: Existencia, usuario_id: uuid.UUID) -> None:
        """Un producto que se vuelve a contar empieza sin lo que habia quedado."""
        datos = {"tipo": TIPO_AJUSTE, "motivo": MOTIVO_REINICIO, "usuario_id": usuario_id}
        if existencia.cantidad > 0:
            self.kardex.salida(existencia, existencia.cantidad, **datos)
        elif existencia.cantidad < 0:
            self.kardex.entrada(existencia, -existencia.cantidad, existencia.ultimo_costo, **datos)

    def ajustar(
        self, empresa_id: uuid.UUID, producto_id: uuid.UUID, data: AjusteInventarioRequest, usuario_id: uuid.UUID
    ) -> DetalleExistenciaResponse:
        existencia = self._para_cambiar(empresa_id, producto_id)
        datos = {"tipo": TIPO_AJUSTE, "motivo": data.motivo, "nota": data.nota, "usuario_id": usuario_id}
        costo = data.costo_unitario if data.costo_unitario is not None else existencia.ultimo_costo
        if data.motivo == MOTIVO_CONTEO:
            diferencia = data.cantidad - existencia.cantidad
        else:
            diferencia = data.cantidad if data.motivo == MOTIVO_ENTRADA else -data.cantidad
        if diferencia > 0:
            self.kardex.entrada(existencia, diferencia, costo, **datos)
        elif diferencia < 0:
            self.kardex.salida(existencia, -diferencia, **datos)
        self.db.commit()
        return self.detalle(empresa_id, producto_id)

    def cambiar_minima(
        self, empresa_id: uuid.UUID, producto_id: uuid.UUID, minima: Decimal | None
    ) -> DetalleExistenciaResponse:
        self._para_cambiar(empresa_id, producto_id).minima = minima
        self.db.commit()
        return self.detalle(empresa_id, producto_id)

    def dejar_de_controlar(self, empresa_id: uuid.UUID, producto_id: uuid.UUID) -> None:
        self._para_cambiar(empresa_id, producto_id).activa = False
        self.db.commit()

    def configuracion(self, empresa_id: uuid.UUID) -> ConfiguracionInventario:
        return ConfiguracionInventario(vender_sin_existencias=self.db.get(Empresa, empresa_id).vender_sin_existencias)

    def configurar(self, empresa_id: uuid.UUID, data: ConfiguracionInventario) -> ConfiguracionInventario:
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        self.db.get(Empresa, empresa_id).vender_sin_existencias = data.vender_sin_existencias
        self.db.commit()
        return data

    # --- Internos ------------------------------------------------------------

    def _para_cambiar(self, empresa_id: uuid.UUID, producto_id: uuid.UUID) -> Existencia:
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        ProductoService(self.db).obtener(empresa_id, producto_id)
        existencia = self.kardex.bloquear(empresa_id, [producto_id]).get(producto_id)
        if existencia is None:
            raise HTTPException(status.HTTP_409_CONFLICT, "Este producto todavía no maneja existencias.")
        return existencia

    def _existencia(self, producto_id: uuid.UUID) -> Existencia | None:
        return self.db.execute(
            select(Existencia).where(Existencia.producto_id == producto_id, Existencia.activa)
        ).scalar_one_or_none()

    @staticmethod
    def _condiciones(empresa_id: uuid.UUID, filtro: str) -> list:
        condiciones = [Producto.empresa_id == empresa_id, Producto.eliminado.is_(None)]
        if filtro == "sin_control":
            return [*condiciones, Producto.tipo == "bien", Existencia.producto_id.is_(None)]
        condiciones.append(Existencia.producto_id.is_not(None))
        if filtro == "agotados":
            condiciones.append(_agotado)
        elif filtro == "bajas":
            condiciones.append(_baja)
        return condiciones

    def _resumen(self, empresa_id: uuid.UUID) -> ResumenInventario:
        vigente = (Producto.empresa_id == empresa_id, Producto.eliminado.is_(None))
        controlados, sin_control, bajas, agotados = self.db.execute(
            select(
                func.count(Existencia.producto_id),
                func.count(case((and_(Existencia.producto_id.is_(None), Producto.tipo == "bien"), 1))),
                func.count(case((_baja, 1))),
                func.count(case((_agotado, 1))),
            )
            .select_from(Producto)
            .outerjoin(Existencia, and_(Existencia.producto_id == Producto.id, Existencia.activa))
            .where(*vigente)
        ).one()
        valor = self.db.execute(
            select(func.coalesce(func.sum(LoteInventario.cantidad * LoteInventario.costo_unitario), 0))
            .join(Existencia, Existencia.producto_id == LoteInventario.producto_id)
            .join(Producto, Producto.id == LoteInventario.producto_id)
            .where(*vigente, Existencia.activa)
        ).scalar_one()
        return ResumenInventario(
            productos=controlados,
            sin_control=sin_control,
            bajas=bajas,
            agotados=agotados,
            valor_total=round(float(valor), 2),
        )

    def _valores(self, producto_ids: list[uuid.UUID]) -> dict[uuid.UUID, Decimal]:
        if not producto_ids:
            return {}
        return dict(
            self.db.execute(
                select(LoteInventario.producto_id, func.sum(LoteInventario.cantidad * LoteInventario.costo_unitario))
                .where(LoteInventario.producto_id.in_(producto_ids))
                .group_by(LoteInventario.producto_id)
            ).all()
        )

    @staticmethod
    def _datos(producto: Producto, existencia: Existencia | None, valor: Decimal) -> dict:
        datos = {
            "producto_id": producto.id,
            "codigo": producto.codigo,
            "codigo_barras": producto.codigo_barras,
            "nombre": producto.nombre,
            "unidad_medida": producto.unidad_medida,
            "nivel": "sin_control",
        }
        if existencia is None:
            return datos
        return datos | {
            "nivel": nivel_existencia(existencia.cantidad, existencia.minima),
            "cantidad": float(existencia.cantidad),
            "minima": float(existencia.minima) if existencia.minima is not None else None,
            "ultimo_costo": float(existencia.ultimo_costo),
            "valor": round(float(valor), 2),
        }

    def _lotes(self, producto_id: uuid.UUID) -> list[LoteResponse]:
        filas = self.db.execute(
            select(LoteInventario, MovimientoInventario)
            .join(MovimientoInventario, MovimientoInventario.id == LoteInventario.movimiento_id)
            .where(LoteInventario.producto_id == producto_id, LoteInventario.cantidad > 0)
            .order_by(LoteInventario.orden)
        ).all()
        return [
            LoteResponse(
                id=lote.id,
                fecha=lote.creado,
                origen=descripcion_movimiento(movimiento),
                cantidad_inicial=float(lote.cantidad_inicial),
                cantidad=float(lote.cantidad),
                costo_unitario=float(lote.costo_unitario),
            )
            for lote, movimiento in filas
        ]

    @staticmethod
    def _movimiento(m: MovimientoInventario) -> MovimientoResponse:
        return MovimientoResponse(
            id=m.id,
            fecha=m.creado,
            tipo=m.tipo,
            descripcion=descripcion_movimiento(m),
            nota=m.nota,
            cantidad=float(m.cantidad),
            saldo=float(m.saldo),
            costo_total=float(m.costo_total),
            provisional=any(c.lote_id is None and c.cantidad > c.devuelta for c in m.consumos),
            costos=[
                CostoDeSalida(
                    cantidad=float(c.cantidad),
                    costo_unitario=float(c.costo_unitario),
                    fecha_lote=c.lote.creado if c.lote else None,
                    provisional=c.lote_id is None and c.cantidad > c.devuelta,
                )
                for c in m.consumos
            ],
            factura_id=m.factura_id,
            nota_credito_id=m.nota_credito_id,
            compra_id=m.compra_id,
            venta_id=m.venta_id,
            documento=numero_documento(m),
            usuario=m.usuario.email if m.usuario else None,
        )
