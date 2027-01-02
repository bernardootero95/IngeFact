"""La caja de Punto de venta: turno, venta, cobro y cierre."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, field_validator

from src.domain.cantidad import cantidad_valida
from src.domain.credito import Dinero
from src.domain.medio_pago import MedioPago

TipoVenta = Literal["factura", "remision"]
TIPOS_VENTA = ("factura", "remision")
FiltroVentas = Literal["todas", "factura", "remision", "por_enviar", "por_corregir"]
TipoMovimiento = Literal["entrada", "salida"]
TIPOS_MOVIMIENTO_CAJA = ("entrada", "salida")
ALCANCES_PRECIO = ("venta", "producto")

MEDIO_EFECTIVO = "efectivo"
MAX_LINEAS = 300
MAX_PAGOS = 10
MAX_VALOR = Decimal("99999999999")
CERO = Decimal("0")

DineroOCero = Annotated[
    Decimal, Field(ge=0, le=MAX_VALOR, allow_inf_nan=False), AfterValidator(lambda v: round(v, 2))
]


def _texto(v: str | None) -> str | None:
    return (v or "").strip() or None


# --- Turno -------------------------------------------------------------------


class AbrirTurnoRequest(BaseModel):
    base: DineroOCero


class MovimientoCajaRequest(BaseModel):
    # Lo genera quien llama: si se repite el envio, no se registra dos veces.
    id: uuid.UUID
    tipo: TipoMovimiento
    valor: Dinero
    motivo: str = Field(max_length=200)

    @field_validator("motivo")
    @classmethod
    def motivo_obligatorio(cls, v: str) -> str:
        if not (v := v.strip()):
            raise ValueError("Escribe el motivo.")
        return v


class CerrarTurnoRequest(BaseModel):
    contado: DineroOCero
    nota: str | None = Field(default=None, max_length=300)

    _nota = field_validator("nota")(_texto)


class MovimientoCajaResponse(BaseModel):
    id: uuid.UUID
    tipo: str
    valor: float
    motivo: str
    usuario: str | None
    creado: datetime


class MedioDelTurno(BaseModel):
    medio: str
    nombre: str
    valor: float


class TotalesPorTipo(BaseModel):
    cantidad: int = 0
    total: float = 0


class TurnoResponse(BaseModel):
    id: uuid.UUID
    caja_id: uuid.UUID
    caja: str
    abierto: datetime
    abierto_por: str | None
    base: float
    cerrado: datetime | None
    cerrado_por: str | None
    # Abierto desde un dia anterior: se avisa para que lo cierren.
    de_otro_dia: bool
    facturas: TotalesPorTipo
    remisiones: TotalesPorTipo
    total_ventas: float
    a_credito: float
    medios: list[MedioDelTurno]
    entradas: float
    salidas: float
    efectivo_esperado: float
    contado: float | None
    diferencia: float | None
    nota_cierre: str | None
    movimientos: list[MovimientoCajaResponse]


class TurnoListItemResponse(BaseModel):
    id: uuid.UUID
    abierto: datetime
    cerrado: datetime | None
    abierto_por: str | None
    diferencia: float | None


class TurnosResponse(BaseModel):
    items: list[TurnoListItemResponse]
    total: int
    pagina: int
    por_pagina: int


# --- Estado de la caja -------------------------------------------------------


class EstadoCajaResponse(BaseModel):
    """Lo que la pantalla necesita para empezar a vender."""

    caja_id: uuid.UUID
    caja: str
    turno: TurnoResponse | None
    remisiones_activas: bool
    control_credito: bool
    bloquea_sin_existencias: bool
    # Por que hoy no se puede facturar; None si se puede.
    motivo_sin_factura: str | None
    # Por que no se puede vender nada (plan vencido); None si se puede.
    motivo_sin_venta: str | None
    documentos_disponibles: int | None
    por_corregir: int


class ProductoCajaResponse(BaseModel):
    id: uuid.UUID
    codigo: str
    codigo_barras: str | None
    nombre: str
    unidad_medida: str
    tipo: str
    # Con IVA: es el que se cobra.
    precio: float
    tarifa_impuesto: float
    # Lo ultimo que costo, con el mismo IVA, para avisar si se vende por debajo.
    costo: float | None
    # None si no se le llevan existencias.
    existencia: float | None
    # El texto buscado es exactamente su codigo o su codigo de barras.
    exacto: bool = False


class ProductosVigentesRequest(BaseModel):
    ids: list[uuid.UUID] = Field(max_length=MAX_LINEAS)


class ActualizarPrecioRequest(BaseModel):
    precio: Dinero


# --- Venta -------------------------------------------------------------------


class LineaVentaRequest(BaseModel):
    producto_id: uuid.UUID
    cantidad: float = Field(le=1_000_000, allow_inf_nan=False)
    # Por unidad y con IVA. Sin el, el del catalogo.
    precio: Dinero | None = None
    # En pesos, sobre toda la linea.
    descuento: DineroOCero = CERO

    _cantidad = field_validator("cantidad")(cantidad_valida)


class PagoRequest(BaseModel):
    medio: MedioPago
    # En efectivo, lo que entrega el cliente: el cambio lo calcula la venta.
    valor: Dinero


class CrearVentaRequest(BaseModel):
    # Lo genera quien llama: si se repite el envio, devuelve la misma venta.
    id: uuid.UUID
    tipo: TipoVenta
    # Sin el, consumidor final.
    cliente_id: uuid.UUID | None = None
    lineas: list[LineaVentaRequest] = Field(min_length=1, max_length=MAX_LINEAS)
    # En pesos, sobre toda la venta.
    descuento: DineroOCero = CERO
    pagos: list[PagoRequest] = Field(default_factory=list, max_length=MAX_PAGOS)
    # Lo que no se paga ahora queda debiendose.
    a_credito: bool = False
    # Solo sin control de credito; con el, lo pone el plazo del cliente.
    vencimiento: date | None = None
    # El total que vio el cajero: si no coincide, cambio un precio mientras tanto.
    total: Dinero


class LineaVentaResponse(BaseModel):
    producto_id: uuid.UUID
    codigo: str | None
    descripcion: str
    unidad_medida: str
    cantidad: float
    precio: float
    descuento: float
    tarifa_impuesto: float
    impuesto: float
    total: float


class PagoResponse(BaseModel):
    medio: str
    nombre: str
    valor: float


class ImpuestoVenta(BaseModel):
    tarifa: float
    base: float
    valor: float


class ResolucionVenta(BaseModel):
    numero: str
    prefijo: str
    desde: int
    hasta: int
    fecha_inicio: date
    fecha_fin: date


class VentaListItemResponse(BaseModel):
    id: uuid.UUID
    tipo: str
    numero: str
    cliente: str
    total: float
    a_credito: float
    # Ante la DIAN; None en una remision.
    estado_dian: str | None
    factura_id: uuid.UUID | None
    creado: datetime


class VentasResponse(BaseModel):
    items: list[VentaListItemResponse]
    total: int
    pagina: int
    por_pagina: int


class VentaResponse(VentaListItemResponse):
    turno_id: uuid.UUID
    caja: str
    vendedor: str | None
    cliente_id: uuid.UUID
    cliente_identificacion: str
    subtotal: float
    impuestos: float
    descuentos: float
    detalle_impuestos: list[ImpuestoVenta]
    lineas: list[LineaVentaResponse]
    pagos: list[PagoResponse]
    recibido: float
    cambio: float
    vencimiento: date | None
    cufe: str | None
    qr: str | None
    razon_rechazo: str | None
    # Por que aun no ha salido a la DIAN, si ya se intento.
    error_envio: str | None
    resolucion: ResolucionVenta | None


class ReenviarVentaRequest(BaseModel):
    # Si el problema era el cliente, a nombre de quien queda.
    cliente_id: uuid.UUID | None = None


class CambioPrecioResponse(BaseModel):
    id: uuid.UUID
    producto: str
    alcance: str
    anterior: float
    nuevo: float
    usuario: str | None
    venta: str | None
    creado: datetime


class CambiosPrecioResponse(BaseModel):
    items: list[CambioPrecioResponse]
    total: int
    pagina: int
    por_pagina: int
