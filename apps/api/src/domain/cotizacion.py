import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, field_validator, model_validator

from src.domain.factura import MAX_LARGO_NOTAS, FacturaLineaResponse, LineaFacturaRequest

PREFIJO_COTIZACION = "COT-"
MAX_LARGO_CONDICIONES = 1000

# Cotizaciones sin facturar que admite cada documento del paquete (decision de
# negocio 2026-12-29): evita usar IngeFact solo para cotizar.
COTIZACIONES_POR_DOCUMENTO = 2

ESTADO_VENCIDA = "vencida"
ESTADO_FACTURADA = "facturada"
# Estados desde los que se puede crear la factura. Una vencida se admite: el
# cliente puede aceptar un dia tarde y el vendedor decide si sostiene el precio.
ESTADOS_FACTURABLES = ("emitida", "aceptada", ESTADO_VENCIDA)


def esta_facturada(cotizacion) -> bool:
    return cotizacion.factura is not None and cotizacion.factura.eliminado is None


def estado_visible(cotizacion, hoy: date) -> str:
    if esta_facturada(cotizacion):
        return ESTADO_FACTURADA
    if cotizacion.estado == "emitida" and cotizacion.valida_hasta < hoy:
        return ESTADO_VENCIDA
    return cotizacion.estado


def _texto_opcional(v: str | None, maximo: int, nombre: str) -> str | None:
    if v is None:
        return None
    v = v.strip()
    if len(v) > maximo:
        raise ValueError(f"{nombre} no pueden superar {maximo} caracteres.")
    return v or None


class GuardarCotizacionRequest(BaseModel):
    cliente_id: uuid.UUID
    fecha: date
    valida_hasta: date
    lineas: list[LineaFacturaRequest]
    notas: str | None = None
    condiciones: str | None = None

    @field_validator("lineas")
    @classmethod
    def al_menos_una_linea(cls, v: list[LineaFacturaRequest]) -> list[LineaFacturaRequest]:
        if not v:
            raise ValueError("La cotización debe tener al menos una línea.")
        return v

    @field_validator("notas")
    @classmethod
    def normalizar_notas(cls, v: str | None) -> str | None:
        # Mismo tope de la factura: las notas pasan a ella al convertirla.
        return _texto_opcional(v, MAX_LARGO_NOTAS, "Las notas")

    @field_validator("condiciones")
    @classmethod
    def normalizar_condiciones(cls, v: str | None) -> str | None:
        return _texto_opcional(v, MAX_LARGO_CONDICIONES, "Las condiciones")

    @model_validator(mode="after")
    def validez_posterior_a_la_fecha(self) -> "GuardarCotizacionRequest":
        if self.valida_hasta < self.fecha:
            raise ValueError("La fecha de validez no puede ser anterior a la fecha de la cotización.")
        return self


class ResponderCotizacionRequest(BaseModel):
    """Lo que contesto el cliente. "emitida" deshace una respuesta marcada por error."""

    estado: Literal["emitida", "aceptada", "rechazada"]


class LimiteCotizacionesResponse(BaseModel):
    maximo: int
    usadas: int
    disponibles: int


class FacturaDeCotizacionResponse(BaseModel):
    id: str
    numero_completo: str | None
    estado: str


class CotizacionListItemResponse(BaseModel):
    id: str
    cliente_nombre: str
    cliente_correo: str | None
    fecha: date
    valida_hasta: date
    numero_completo: str | None
    estado: str
    total: float

    @staticmethod
    def from_model(cotizacion, hoy: date) -> "CotizacionListItemResponse":
        return CotizacionListItemResponse(
            id=str(cotizacion.id),
            cliente_nombre=cotizacion.cliente.nombre,
            cliente_correo=cotizacion.cliente.correo_electronico,
            fecha=cotizacion.fecha,
            valida_hasta=cotizacion.valida_hasta,
            numero_completo=cotizacion.numero_completo,
            estado=estado_visible(cotizacion, hoy),
            total=float(cotizacion.total),
        )


class CotizacionResponse(CotizacionListItemResponse):
    cliente_id: str
    subtotal: float
    total_impuestos: float
    notas: str | None
    condiciones: str | None
    fecha_emision: datetime | None
    factura: FacturaDeCotizacionResponse | None
    lineas: list[FacturaLineaResponse]

    @staticmethod
    def from_model(cotizacion, hoy: date) -> "CotizacionResponse":
        factura = cotizacion.factura if esta_facturada(cotizacion) else None
        return CotizacionResponse(
            **CotizacionListItemResponse.from_model(cotizacion, hoy).model_dump(),
            cliente_id=str(cotizacion.cliente_id),
            subtotal=float(cotizacion.subtotal),
            total_impuestos=float(cotizacion.total_impuestos),
            notas=cotizacion.notas,
            condiciones=cotizacion.condiciones,
            fecha_emision=cotizacion.fecha_emision,
            factura=FacturaDeCotizacionResponse(
                id=str(factura.id), numero_completo=factura.numero_completo, estado=factura.estado
            )
            if factura
            else None,
            lineas=[FacturaLineaResponse.from_model(linea) for linea in cotizacion.lineas],
        )
