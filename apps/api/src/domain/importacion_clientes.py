"""Reglas de la importacion masiva de clientes desde Excel: que columnas trae
el archivo y como se convierte cada fila en un cliente. Sin BD ni red."""

import re
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel, ValidationError, field_validator

from src.core.lector_excel import MensajesExcel, normalizar_texto, texto_celda
from src.core.nit import NIT_IDENTIFICATION_TYPE, nit_check_digit
from src.domain.cliente import CrearClienteRequest

MAX_CLIENTES_POR_ARCHIVO = 2000
MAX_BYTES_ARCHIVO = 5 * 1024 * 1024
HOJA_CLIENTES = "Clientes"

REGIMENES_FISCALES = {"48": "Responsable de IVA", "49": "No responsable de IVA"}

# Campo -> encabezado de la plantilla, en orden. El * marca los obligatorios.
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
COLUMNAS_OBLIGATORIAS = tuple(campo for campo, titulo in COLUMNAS_PLANTILLA.items() if titulo.endswith("*"))

# Encabezado normalizado -> campo. Ademas de la plantilla se aceptan los
# titulos de la hoja "Clientes" del Excel que exporta IngeFact y variantes
# comunes, para poder subir un listado propio sin rehacerlo.
COLUMNAS = {
    **{normalizar_texto(titulo.replace("*", "")): campo for campo, titulo in COLUMNAS_PLANTILLA.items()},
    "tipo de identificacion": "tipo_identificacion",
    "tipo documento": "tipo_identificacion",
    "tipo de documento": "tipo_identificacion",
    "numero de identificacion": "numero_identificacion",
    "numero documento": "numero_identificacion",
    "numero de documento": "numero_identificacion",
    "identificacion": "numero_identificacion",
    "digito de verificacion": "digito_verificacion",
    "nombre": "nombre",
    "razon social": "nombre",
    "nombre completo": "nombre",
    "correo electronico": "correo_electronico",
    "email": "correo_electronico",
    "celular": "telefono",
    "tipo de organizacion": "tipo_organizacion",
    "tributo": "tributo",
}


def _titulo(campo: str) -> str:
    return COLUMNAS_PLANTILLA[campo].rstrip(" *")


MENSAJES = MensajesExcel(
    invalido="El archivo no es un Excel válido. Guárdalo como .xlsx y vuelve a subirlo.",
    grande="El archivo es demasiado grande. Divídelo en varios archivos.",
    faltan_columnas=(
        "Al archivo le faltan columnas obligatorias. La primera fila debe tener estos títulos: "
        + ", ".join(_titulo(campo) for campo in COLUMNAS_OBLIGATORIAS)
        + "."
    ),
    demasiadas_filas=f"El archivo tiene más de {MAX_CLIENTES_POR_ARCHIVO} clientes. Divídelo en varios archivos.",
)

ALIAS_TIPO_IDENTIFICACION = {
    "rc": "11",
    "ti": "12",
    "cc": "13",
    "cedula": "13",
    "te": "21",
    "ce": "22",
    "nit": "31",
    "pa": "41",
    "pep": "47",
    "ppt": "48",
}
# Tarjeta de identidad, cedula y NIT: solo numeros.
TIPOS_SOLO_NUMEROS = {"12", "13", NIT_IDENTIFICATION_TYPE}
LARGO_MAXIMO = {"numero_identificacion": 50, "nombre": 255, "correo_electronico": 150, "telefono": 50}

_NUMERO_CON_MILES = re.compile(r"[0-9]{1,3}([.,][0-9]{3})+")
_NIT_CON_DV = re.compile(r"(.+?)-([0-9])")


@dataclass(frozen=True)
class CatalogosCliente:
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


def _sin_ceros(codigo: str) -> str:
    return codigo.strip().lower().lstrip("0")


def buscar_codigo(texto: str, catalogo: dict[str, str], alias: dict[str, str] | None = None) -> str | None:
    """Acepta el codigo ("31"), la opcion de la plantilla ("31 - NIT"), el
    nombre ("NIT") o una abreviatura. Excel guarda "01" como el numero 1, por
    eso se comparan los codigos sin ceros a la izquierda."""
    for candidato in (texto, texto.split(" - ")[0]):
        for codigo in catalogo:
            if _sin_ceros(codigo) == _sin_ceros(candidato):
                return codigo
    buscado = normalizar_texto(texto)
    for codigo, nombre in catalogo.items():
        if normalizar_texto(nombre) == buscado:
            return codigo
    codigo = (alias or {}).get(buscado.replace(".", ""))
    return codigo if codigo in catalogo else None


def _limpiar_numero(texto: str) -> str:
    texto = re.sub(r"\s+", "", texto)
    return re.sub(r"[.,]", "", texto) if _NUMERO_CON_MILES.fullmatch(texto) else texto


def _normalizar_identificacion(valores: dict[str, str]) -> str | None:
    """Deja en `valores` el numero limpio y, si es NIT, su DV. El DV puede
    venir en su columna, pegado al NIT ("900123456-8") o no venir: en ese
    caso se calcula, igual que en el formulario. Devuelve el error, si hay."""
    tipo = valores["tipo_identificacion"]
    numero = re.sub(r"\s+", "", valores["numero_identificacion"])
    dv = valores["digito_verificacion"]
    if tipo == NIT_IDENTIFICATION_TYPE and (partes := _NIT_CON_DV.fullmatch(numero)):
        numero, dv_pegado = partes.groups()
        dv = dv or dv_pegado
    numero = _limpiar_numero(numero)
    valores["numero_identificacion"] = numero
    valores["digito_verificacion"] = ""
    if not numero or tipo not in TIPOS_SOLO_NUMEROS:
        return None
    if not re.fullmatch(r"[0-9]+", numero):
        return "El número de identificación solo debe tener números."
    if tipo != NIT_IDENTIFICATION_TYPE:
        return None
    valores["digito_verificacion"] = nit_check_digit(numero)
    if dv and dv != valores["digito_verificacion"]:
        return f"El DV {dv[:5]} no corresponde al NIT {numero[:20]}. Revisa el número."
    return None


def interpretar_fila(
    crudos: dict[str, Any], catalogos: CatalogosCliente
) -> tuple[dict[str, str], CrearClienteRequest | None, list[str]]:
    """Devuelve (valores leidos, cliente o None, errores para el usuario).
    Reune todos los errores de la fila para que se corrijan de una vez."""
    valores = {campo: texto_celda(crudos.get(campo)) for campo in COLUMNAS_PLANTILLA}
    errores = [f"Falta {_titulo(campo).lower()}." for campo in COLUMNAS_OBLIGATORIAS if not valores[campo]]

    for campo, catalogo in catalogos.por_campo().items():
        if not valores[campo]:
            continue
        alias = ALIAS_TIPO_IDENTIFICACION if campo == "tipo_identificacion" else None
        codigo = buscar_codigo(valores[campo], catalogo, alias)
        if codigo is None:
            errores.append(f'{_titulo(campo)}: "{valores[campo][:60]}" no está en la lista.')
        else:
            valores[campo] = codigo

    if error := _normalizar_identificacion(valores):
        errores.append(error)
    errores.extend(
        f"{_titulo(campo)}: máximo {largo} caracteres."
        for campo, largo in LARGO_MAXIMO.items()
        if len(valores[campo]) > largo
    )

    cliente = None
    try:
        cliente = CrearClienteRequest(**{campo: valor or None for campo, valor in valores.items()})
    except ValidationError as exc:
        if valores["correo_electronico"] and any("correo_electronico" in e["loc"] for e in exc.errors()):
            errores.append(f'El correo "{valores["correo_electronico"][:60]}" no es válido.')
        elif not errores:
            errores.extend(e["msg"].removeprefix("Value error, ") for e in exc.errors())
    return valores, None if errores else cliente, errores


class ArchivoClientesRequest(BaseModel):
    nombre_archivo: str
    contenido_base64: str

    @field_validator("nombre_archivo")
    @classmethod
    def es_excel(cls, v: str) -> str:
        if not v.lower().endswith(".xlsx"):
            raise ValueError("Sube el archivo en Excel (.xlsx).")
        return v

    @field_validator("contenido_base64")
    @classmethod
    def tamano_valido(cls, v: str) -> str:
        if len(v) * 3 // 4 > MAX_BYTES_ARCHIVO:
            raise ValueError("El archivo pesa más de 5 MB. Divídelo en varios archivos.")
        return v


class ClienteDeArchivoResponse(BaseModel):
    fila: int
    numero_identificacion: str
    nombre: str
    correo_electronico: str


class FilaConErrorResponse(BaseModel):
    fila: int
    numero_identificacion: str
    nombre: str
    errores: list[str]


class RevisionImportacionResponse(BaseModel):
    total_filas: int
    nuevos: list[ClienteDeArchivoResponse]
    existentes: int
    con_error: list[FilaConErrorResponse]


class ResultadoImportacionResponse(BaseModel):
    importados: int
    existentes: int
    con_error: list[FilaConErrorResponse]
