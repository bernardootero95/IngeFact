import uuid
from decimal import Decimal

from sqlalchemy import Select, and_, case, func, or_, select
from sqlalchemy.orm import Session

from src.application.producto_service import ProductoService
from src.application.suscripcion_service import verificar_plan_vigente
from src.core.calculo_linea import precio_sin_impuesto
from src.domain.caja import CambioPrecioResponse, CambiosPrecioResponse, ProductoCajaResponse
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import CambioPrecio, Existencia, Producto

MAX_RESULTADOS = 40
POR_PAGINA = 50


def _escapar(texto: str) -> str:
    return texto.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class ProductosCaja:
    """El catalogo visto desde la caja: precio final, existencias y cambios de
    precio."""

    def __init__(self, db: Session):
        self.db = db

    def buscar(self, empresa_id: uuid.UUID, texto: str | None = None) -> list[ProductoCajaResponse]:
        """Primero el que tiene ese codigo exacto (el lector), despues por nombre."""
        texto = (texto or "").strip()
        query = self._catalogo(empresa_id).limit(MAX_RESULTADOS)
        if texto:
            patron = f"%{_escapar(texto)}%"
            barras, codigo = Producto.codigo_barras == texto, func.lower(Producto.codigo) == texto.lower()
            query = query.where(
                or_(Producto.nombre.ilike(patron), Producto.codigo.ilike(patron), Producto.codigo_barras.ilike(patron))
            ).order_by(case((barras, 0), (codigo, 1), else_=2))
        filas = self.db.execute(query.order_by(Producto.nombre, Producto.id)).all()
        return [self._producto(producto, existencia, texto) for producto, existencia in filas]

    def vigentes(self, empresa_id: uuid.UUID, ids: list[uuid.UUID]) -> list[ProductoCajaResponse]:
        """Los del carrito como estan hoy; los eliminados no vienen."""
        filas = self.db.execute(self._catalogo(empresa_id).where(Producto.id.in_(ids))).all()
        return [self._producto(producto, existencia) for producto, existencia in filas]

    @staticmethod
    def _catalogo(empresa_id: uuid.UUID) -> Select:
        return (
            select(Producto, Existencia)
            .outerjoin(Existencia, and_(Existencia.producto_id == Producto.id, Existencia.activa))
            .where(Producto.empresa_id == empresa_id, Producto.eliminado.is_(None))
        )

    def obtener(self, empresa_id: uuid.UUID, producto_id: uuid.UUID) -> ProductoCajaResponse:
        producto = ProductoService(self.db).obtener(empresa_id, producto_id)
        existencia = self.db.get(Existencia, producto_id)
        return self._producto(producto, existencia if existencia and existencia.activa else None)

    def actualizar_precio(
        self, empresa_id: uuid.UUID, producto_id: uuid.UUID, precio: Decimal, usuario_id: uuid.UUID
    ) -> ProductoCajaResponse:
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        producto = ProductoService(self.db).obtener(empresa_id, producto_id)
        anterior = Decimal(str(producto.precio_final))
        if precio != anterior:
            producto.precio = precio_sin_impuesto(
                float(precio), float(producto.tarifa_impuesto or 0), float(producto.valor_impuesto_excluido or 0)
            )
            producto.precio_venta = precio
            self.db.add(
                CambioPrecio(
                    empresa_id=empresa_id, producto_id=producto.id, usuario_id=usuario_id, alcance="producto",
                    anterior=anterior, nuevo=precio,
                )
            )
            self.db.commit()
        return self.obtener(empresa_id, producto_id)

    def cambios_de_precio(self, empresa_id: uuid.UUID, pagina: int = 1) -> CambiosPrecioResponse:
        donde = CambioPrecio.empresa_id == empresa_id
        cambios = self.db.execute(
            select(CambioPrecio)
            .where(donde)
            .order_by(CambioPrecio.creado.desc(), CambioPrecio.id)
            .offset((pagina - 1) * POR_PAGINA)
            .limit(POR_PAGINA)
        ).scalars()
        return CambiosPrecioResponse(
            items=[
                CambioPrecioResponse(
                    id=c.id, producto=c.producto.nombre, alcance=c.alcance, anterior=c.anterior, nuevo=c.nuevo,
                    usuario=c.usuario.nombre if c.usuario else None, venta=c.venta.numero if c.venta else None,
                    creado=c.creado,
                )
                for c in cambios
            ],
            total=self.db.execute(select(func.count()).select_from(CambioPrecio).where(donde)).scalar_one(),
            pagina=pagina,
            por_pagina=POR_PAGINA,
        )

    @staticmethod
    def _producto(producto: Producto, existencia: Existencia | None, texto: str = "") -> ProductoCajaResponse:
        tarifa = float(producto.tarifa_impuesto or 0)
        costo = None
        if existencia is not None and existencia.ultimo_costo > 0:
            costo = round(float(existencia.ultimo_costo) * (1 + tarifa / 100), 2)
        return ProductoCajaResponse(
            id=producto.id,
            codigo=producto.codigo,
            codigo_barras=producto.codigo_barras,
            nombre=producto.nombre,
            unidad_medida=producto.unidad_medida,
            tipo=producto.tipo,
            precio=producto.precio_final,
            tarifa_impuesto=tarifa,
            costo=costo,
            existencia=float(existencia.cantidad) if existencia is not None else None,
            exacto=bool(texto) and texto.lower() in (producto.codigo.lower(), (producto.codigo_barras or "").lower()),
        )
