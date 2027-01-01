"""Compras a proveedores: cuentas de una linea, comparacion de precios y datos
que entran y salen de la API."""

import hashlib
import unicodedata
import uuid
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, field_validator, model_validator

from src.domain.factura_recibida import CrearFacturaRecibidaRequest
from src.domain.inventario import CERO, MAX_CANTIDAD, Cantidad, Costo

ESTADO_BORRADOR = "borrador"
ESTADO_CONFIRMADA = "confirmada"
ESTADO_ANULADA = "anulada"
ESTADOS_COMPRA = (ESTADO_BORRADOR, ESTADO_CONFIRMADA, ESTADO_ANULADA)
EstadoCompra = Literal["borrador", "confirmada", "anulada"]

# Regimen "no responsable de IVA": no lo descuenta, asi que es un costo.
REGIMEN_NO_RESPONSABLE_IVA = "49"
MAX_LINEAS = 1000
CENTAVO = Decimal("0.01")
CUATRO_DECIMALES = Decimal("0.0001")


def pesos(valor: Decimal) -> Decimal:
    return valor.quantize(CENTAVO, rounding=ROUND_HALF_UP)


def numero_clave(numero: str | None) -> str | None:
    return "".join(c for c in (numero or "").upper() if c.isalnum()) or None


def clave_producto(codigo: str | None, descripcion: str) -> str:
    """Identifica un producto del proveedor. Lleva tambien la descripcion
    porque hay proveedores que repiten el mismo codigo en productos distintos."""
    texto = unicodedata.normalize("NFKD", f"{codigo or ''}|{descripcion}".casefold())
    limpio = " ".join("".join(c for c in texto if not unicodedata.combining(c)).split())
    return hashlib.sha256(limpio.encode()).hexdigest()


def unidades_de(cantidad: Decimal, por_empaque: Decimal) -> Decimal:
    unidades = round(cantidad * por_empaque, 3)
    if not 0 < unidades <= MAX_CANTIDAD:
        raise ValueError("Revisa la cantidad y las unidades por empaque.")
    return unidades


def factor_de_ajustes(subtotal: Decimal, descuento: Decimal, cargos: Decimal) -> Decimal:
    """Por cuanto se multiplica cada linea para repartir los descuentos y
    cargos de toda la factura segun lo que vale cada una."""
    if subtotal <= 0:
        return Decimal(1)
    return max((subtotal - descuento + cargos) / subtotal, CERO)


def valores_linea(cantidad: Decimal, costo: Decimal, tarifa_iva: Decimal, con_iva: bool) -> tuple[Decimal, Decimal]:
    """Subtotal e IVA de una linea escrita a mano."""
    bruto = pesos(cantidad * costo)
    if not con_iva:
        return bruto, pesos(bruto * tarifa_iva / 100)
    subtotal = pesos(bruto / (1 + tarifa_iva / 100))
    return subtotal, bruto - subtotal


def por_unidad(
    *, subtotal: Decimal, iva: Decimal, otros: Decimal, unidades: Decimal, factor: Decimal, iva_en_costo: bool
) -> tuple[Decimal, Decimal]:
    """(precio sin IVA, costo real) de cada unidad. `factor` reparte entre las
    lineas los descuentos y cargos de toda la factura. Los impuestos distintos
    al IVA no se recuperan: siempre son costo."""
    neto = subtotal * factor + otros
    costo = neto + (iva if iva_en_costo else CERO)
    return tuple((v / unidades).quantize(CUATRO_DECIMALES, rounding=ROUND_HALF_UP) for v in (neto, costo))


def variacion(precio: Decimal, anterior: Decimal) -> float | None:
    """Porcentaje que subio (positivo) o bajo (negativo)."""
    return round(float((precio - anterior) / anterior * 100), 1) if anterior > 0 else None


# --- Entrada -----------------------------------------------------------------


def _mayor_a_cero(valor: Decimal) -> Decimal:
    if valor <= 0:
        raise ValueError("La cantidad debe ser mayor a 0.")
    return valor


CantidadPositiva = Annotated[Cantidad, AfterValidator(_mayor_a_cero)]
Notas = Annotated[str | None, Field(max_length=500)]


def _opcional(v: str | None) -> str | None:
    return (v or "").strip() or None


class LineaCompraRequest(BaseModel):
    producto_id: uuid.UUID
    cantidad: CantidadPositiva
    unidades_por_empaque: CantidadPositiva = Decimal(1)
    costo: Costo
    tarifa_iva: Decimal = Field(default=CERO, ge=0, le=100, allow_inf_nan=False)

    @model_validator(mode="after")
    def unidades_validas(self) -> "LineaCompraRequest":
        unidades_de(self.cantidad, self.unidades_por_empaque)
        return self


class CompraManualRequest(BaseModel):
    proveedor_id: uuid.UUID
    numero: str | None = Field(default=None, max_length=50)
    fecha: date
    costos_con_iva: bool = False
    notas: Notas = None
    lineas: list[LineaCompraRequest] = Field(min_length=1, max_length=MAX_LINEAS)

    _limpiar = field_validator("numero", "notas")(_opcional)


class CompraPorCufeRequest(CrearFacturaRecibidaRequest):
    """Mismas reglas del CUFE que Facturas recibidas."""


class AsignacionLineaRequest(BaseModel):
    id: uuid.UUID
    producto_id: uuid.UUID | None = None
    unidades_por_empaque: CantidadPositiva = Decimal(1)
    sin_inventario: bool = False


class AsignarProductosRequest(BaseModel):
    """Lo unico que se decide en una compra leida de la DIAN."""

    notas: Notas = None
    lineas: list[AsignacionLineaRequest] = Field(max_length=MAX_LINEAS)

    _limpiar = field_validator("notas")(_opcional)


class AnularCompraRequest(BaseModel):
    motivo: str = Field(max_length=300)

    @field_validator("motivo")
    @classmethod
    def obligatorio(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Escribe por qué la anulas.")
        return v.strip()


class PreciosAnterioresRequest(BaseModel):
    fecha: date
    producto_ids: list[uuid.UUID] = Field(max_length=MAX_LINEAS)


# --- Salida ------------------------------------------------------------------


class PrecioAnterior(BaseModel):
    """Con que se compara. `compra`: precio sin IVA de la compra anterior.
    `inventario`: aun no hay compras; es el ultimo costo que se escribio."""

    origen: Literal["compra", "inventario"]
    precio: float
    proveedor: str | None = None
    fecha: date | None = None
    compra_id: uuid.UUID | None = None


class ComparacionResponse(PrecioAnterior):
    # Nula si antes fue gratis: no hay contra que sacar el porcentaje.
    variacion: float | None


class PrecioAnteriorDeProducto(PrecioAnterior):
    producto_id: uuid.UUID


class ProductoDeLinea(BaseModel):
    id: uuid.UUID
    codigo: str
    nombre: str
    tipo: str
    maneja_existencias: bool


class CompraLineaResponse(BaseModel):
    id: uuid.UUID
    producto: ProductoDeLinea | None
    descripcion: str
    codigo_proveedor: str | None
    codigo_barras: str | None
    sin_inventario: bool
    cantidad: float
    unidades_por_empaque: float
    unidades: float
    costo: float
    tarifa_iva: float
    subtotal: float
    iva: float
    otros_impuestos: float
    precio_unitario: float
    costo_unitario: float
    comparacion: ComparacionResponse | None


class CompraListItemResponse(BaseModel):
    id: uuid.UUID
    numero: str | None
    proveedor_nombre: str
    proveedor_nit: str
    fecha: date
    estado: EstadoCompra
    electronica: bool
    total: float


class ComprasResponse(BaseModel):
    items: list[CompraListItemResponse]
    total: int
    pagina: int
    por_pagina: int


class CompraResponse(CompraListItemResponse):
    proveedor_id: uuid.UUID | None
    cufe: str | None
    costos_con_iva: bool
    iva_en_costo: bool
    descuento: float
    cargos: float
    subtotal: float
    iva: float
    otros_impuestos: float
    total_documento: float | None
    notas: str | None
    motivo_anulacion: str | None
    confirmada: datetime | None
    anulada: datetime | None
    lineas: list[CompraLineaResponse]


class PrecioDeProveedor(BaseModel):
    proveedor_nombre: str
    proveedor_nit: str
    compras: int
    ultimo_precio: float
    ultima_fecha: date
    menor_precio: float


class PrecioDeCompra(BaseModel):
    compra_id: uuid.UUID
    numero: str | None
    proveedor_nombre: str
    fecha: date
    unidades: float
    precio_unitario: float
    costo_unitario: float


class PreciosProductoResponse(BaseModel):
    """Del mas reciente al mas antiguo."""

    proveedores: list[PrecioDeProveedor]
    compras: list[PrecioDeCompra]
