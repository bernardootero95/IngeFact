"""Catalogo y venta de Punto de venta (planes anuales con cupo mensual y
bolsas de documentos), como los maneja el admin."""

import uuid
from datetime import date, datetime

from pydantic import BaseModel, Field, field_validator, model_validator

from src.domain.empresa import SuscripcionPuntoVentaResponse, TipoCambioPlan
from src.domain.facturacion_plan import FacturaVentaResponse


class _ConNombre(BaseModel):
    nombre: str = Field(max_length=100)

    @field_validator("nombre")
    @classmethod
    def nombre_no_vacio(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("El nombre es obligatorio.")
        return v


class PlanPuntoVentaRequest(_ConNombre):
    descripcion: str | None = Field(default=None, max_length=300)
    documentos_mes: int = Field(gt=0, le=1_000_000)
    precio_anual: float = Field(ge=0, lt=10**12)
    max_cajas: int = Field(default=1, gt=0, le=1000)
    max_sedes: int = Field(default=1, gt=0, le=1000)
    activo: bool = True

    @field_validator("descripcion")
    @classmethod
    def descripcion_opcional(cls, v: str | None) -> str | None:
        return (v or "").strip() or None


class PlanPuntoVentaResponse(BaseModel):
    id: uuid.UUID
    nombre: str
    descripcion: str | None
    documentos_mes: int
    precio_anual: float
    max_cajas: int
    max_sedes: int
    activo: bool
    # Empresas que hoy tienen este plan sin vencer.
    clientes: int = 0

    model_config = {"from_attributes": True}


class BolsaCatalogoRequest(_ConNombre):
    cantidad: int = Field(gt=0, le=1_000_000)
    precio: float = Field(ge=0, lt=10**12)
    activo: bool = True


class BolsaCatalogoResponse(BaseModel):
    id: uuid.UUID
    nombre: str
    cantidad: int
    precio: float
    activo: bool

    model_config = {"from_attributes": True}


class PlanPuntoVentaEmpresaRequest(BaseModel):
    # Sin tipo: primer plan de Punto de venta de la empresa.
    tipo: TipoCambioPlan | None = None
    plan_id: uuid.UUID
    fecha_inicio: date
    fecha_fin: date
    # Precio de la venta (COP). Sin el: el del plan, o la diferencia entre
    # los dos planes si es una ampliacion.
    precio: float | None = Field(default=None, ge=0, lt=10**12)

    @model_validator(mode="after")
    def fechas_coherentes(self) -> "PlanPuntoVentaEmpresaRequest":
        if self.fecha_fin <= self.fecha_inicio:
            raise ValueError("fecha_fin debe ser posterior a fecha_inicio.")
        return self


class VenderBolsaRequest(BaseModel):
    bolsa_id: uuid.UUID
    precio: float | None = Field(default=None, ge=0, lt=10**12)


class VentaPuntoVentaResponse(SuscripcionPuntoVentaResponse):
    # Factura automatica de la venta; None si el cambio no fue una venta.
    factura: FacturaVentaResponse | None = None


class HistorialEmpresaResponse(BaseModel):
    id: uuid.UUID
    accion: str
    detalle: dict
    admin_email: str | None
    creado: datetime

    model_config = {"from_attributes": True}


class CajaResponse(BaseModel):
    id: uuid.UUID
    nombre: str
    resolucion_configurada: bool = False
