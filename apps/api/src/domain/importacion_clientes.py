"""Que trae el Excel de la importacion masiva de clientes. Las reglas para leer
cada fila estan en importacion_terceros."""

from dataclasses import dataclass, field
from typing import Any

from src.domain import importacion_terceros
from src.domain.cliente import CrearClienteRequest
from src.domain.importacion_terceros import CatalogosTercero, EsquemaImportacion

REGIMENES_FISCALES = {"48": "Responsable de IVA", "49": "No responsable de IVA"}

COLUMNAS_PLANTILLA = {
    "tipo_identificacion": "Tipo identificación *",
    "numero_identificacion": "Número identificación *",
    "digito_verificacion": "DV",
    "nombre": "Nombre o razón social *",
    "correo_electronico": "Correo *",
    "telefono": "Teléfono",
    "regimen_fiscal": "Régimen fiscal *",
    "tipo_organizacion": "Tipo organización",
    "regimen": "Responsabilidad fiscal",
    "tributo": "Responsabilidad tributaria",
}

ESQUEMA_CLIENTES = EsquemaImportacion(
    plural="clientes",
    hoja="Clientes",
    columnas_plantilla=COLUMNAS_PLANTILLA,
    crear_request=CrearClienteRequest,
    # Titulo de la hoja "Clientes" del Excel que exporta IngeFact.
    variantes={"tributo": "tributo"},
)


@dataclass(frozen=True)
class CatalogosCliente(CatalogosTercero):
    """Codigo -> nombre de cada lista de la DIAN que usa un cliente."""

    tipos_identificacion: dict[str, str]
    tipos_organizacion: dict[str, str]
    responsabilidades_fiscales: dict[str, str]
    tributos: dict[str, str]
    regimenes_fiscales: dict[str, str] = field(default_factory=lambda: dict(REGIMENES_FISCALES))

    def por_campo(self) -> dict[str, dict[str, str]]:
        return {
            "tipo_identificacion": self.tipos_identificacion,
            "regimen_fiscal": self.regimenes_fiscales,
            "tipo_organizacion": self.tipos_organizacion,
            "regimen": self.responsabilidades_fiscales,
            "tributo": self.tributos,
        }


def interpretar_fila(
    crudos: dict[str, Any], catalogos: CatalogosCliente
) -> tuple[dict[str, str], CrearClienteRequest | None, list[str]]:
    return importacion_terceros.interpretar_fila(crudos, catalogos, ESQUEMA_CLIENTES)
