"""Inventario: existencias por producto y costo real de cada unidad."""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, field_validator, model_validator

from src.domain.cantidad import DECIMALES_CANTIDAD

TIPO_INICIAL = "inicial"
TIPO_AJUSTE = "ajuste"
TIPO_VENTA = "venta"
TIPO_DEVOLUCION = "devolucion"
TIPO_COMPRA = "compra"
TIPO_ANULACION_COMPRA = "anulacion_compra"
TIPOS_MOVIMIENTO = (
    TIPO_INICIAL, TIPO_AJUSTE, TIPO_VENTA, TIPO_DEVOLUCION, TIPO_COMPRA, TIPO_ANULACION_COMPRA,
)

MOTIVO_CONTEO = "conteo"
MOTIVO_ENTRADA = "entrada"
MOTIVO_REINICIO = "reinicio"
MOTIVOS_SALIDA = ("dano", "perdida", "consumo", "devolucion_proveedor")
MotivoAjuste = Literal["conteo", "entrada", "dano", "perdida", "consumo", "devolucion_proveedor"]

# Conceptos DIAN de nota credito en los que la mercancia vuelve: 1 devolucion,
# 2 anulacion. Los demas son descuentos o ajustes de precio.
MOTIVOS_NOTA_QUE_DEVUELVEN = ("1", "2")

MOTIVO_LABELS = {
    MOTIVO_CONTEO: "Conteo",
    MOTIVO_ENTRADA: "Entrada de mercancía",
    MOTIVO_REINICIO: "Reinicio del control",
    "dano": "Daño",
    "perdida": "Pérdida",
    "consumo": "Consumo propio",
    "devolucion_proveedor": "Devolución al proveedor",
}
TIPO_LABELS = {
    TIPO_INICIAL: "Existencia inicial",
    TIPO_AJUSTE: "Ajuste",
    TIPO_VENTA: "Venta",
    TIPO_DEVOLUCION: "Devolución de venta",
    TIPO_COMPRA: "Compra",
    TIPO_ANULACION_COMPRA: "Anulación de compra",
}

MAX_CANTIDAD = Decimal("9999999999")
MAX_COSTO = Decimal("99999999999")
CERO = Decimal("0")

FiltroInventario = Literal["todos", "bajas", "agotados", "sin_control"]
NivelExistencia = Literal["bien", "baja", "agotado", "sin_control"]


def nivel_existencia(cantidad: Decimal, minima: Decimal | None) -> NivelExistencia:
    if cantidad <= 0:
        return "agotado"
    return "baja" if minima is not None and cantidad <= minima else "bien"


def _redondear(decimales: int):
    def redondear(valor: Decimal) -> Decimal:
        return round(valor, decimales)

    return AfterValidator(redondear)


Cantidad = Annotated[Decimal, Field(ge=0, le=MAX_CANTIDAD, allow_inf_nan=False), _redondear(DECIMALES_CANTIDAD)]
Costo = Annotated[Decimal, Field(ge=0, le=MAX_COSTO, allow_inf_nan=False), _redondear(4)]


class IniciarExistenciaRequest(BaseModel):
    cantidad: Cantidad
    costo_unitario: Costo
    minima: Cantidad | None = None


class AjusteInventarioRequest(BaseModel):
    motivo: MotivoAjuste
    # En un conteo, lo que hay de verdad; en los demas, lo que entra o sale.
    cantidad: Cantidad
    # Solo si entra mercancia. Sin el, el ultimo costo del producto.
    costo_unitario: Costo | None = None
    nota: str | None = Field(default=None, max_length=300)

    @field_validator("nota")
    @classmethod
    def nota_opcional(cls, v: str | None) -> str | None:
        return (v or "").strip() or None

    @model_validator(mode="after")
    def coherente(self) -> "AjusteInventarioRequest":
        if self.motivo != MOTIVO_CONTEO and self.cantidad == 0:
            raise ValueError("La cantidad debe ser mayor a 0.")
        if self.motivo == MOTIVO_ENTRADA and self.costo_unitario is None:
            raise ValueError("Escribe cuánto costó cada unidad.")
        return self


class ExistenciaMinimaRequest(BaseModel):
    minima: Cantidad | None = None


class ConfiguracionInventario(BaseModel):
    vender_sin_existencias: bool


class ExistenciaResponse(BaseModel):
    """Un producto en la lista de inventario. Sin control, las cifras van vacias."""

    producto_id: uuid.UUID
    codigo: str
    codigo_barras: str | None
    nombre: str
    unidad_medida: str
    nivel: NivelExistencia
    cantidad: float | None = None
    minima: float | None = None
    ultimo_costo: float | None = None
    valor: float | None = None


class ResumenInventario(BaseModel):
    productos: int
    sin_control: int
    bajas: int
    agotados: int
    valor_total: float


class InventarioResponse(BaseModel):
    items: list[ExistenciaResponse]
    total: int
    pagina: int
    por_pagina: int
    resumen: ResumenInventario


class LoteResponse(BaseModel):
    id: uuid.UUID
    fecha: datetime
    origen: str
    cantidad_inicial: float
    cantidad: float
    costo_unitario: float


class DetalleExistenciaResponse(ExistenciaResponse):
    precio: float
    desde: datetime | None = None
    # Unidades vendidas sin existencias cuyo costo aun es provisional.
    pendientes: float = 0
    lotes: list[LoteResponse] = []


class CostoDeSalida(BaseModel):
    cantidad: float
    costo_unitario: float
    fecha_lote: datetime | None
    provisional: bool


class MovimientoResponse(BaseModel):
    id: uuid.UUID
    fecha: datetime
    tipo: str
    descripcion: str
    nota: str | None
    cantidad: float
    saldo: float
    costo_total: float
    provisional: bool
    costos: list[CostoDeSalida]
    factura_id: uuid.UUID | None
    nota_credito_id: uuid.UUID | None
    compra_id: uuid.UUID | None
    venta_id: uuid.UUID | None
    documento: str | None
    usuario: str | None


class MovimientosResponse(BaseModel):
    items: list[MovimientoResponse]
    total: int
    pagina: int
    por_pagina: int


class LineaPorVender(BaseModel):
    producto_id: uuid.UUID
    cantidad: Cantidad


class ConsultaFaltantesRequest(BaseModel):
    lineas: list[LineaPorVender] = Field(max_length=1000)
    factura_id: uuid.UUID | None = None


class FaltanteResponse(BaseModel):
    producto_id: uuid.UUID
    nombre: str
    pedida: float
    disponible: float


class FaltantesResponse(BaseModel):
    faltantes: list[FaltanteResponse]
    # La empresa eligio no vender sin existencias: el envio se rechaza.
    bloquea: bool
