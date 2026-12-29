"""Reglas comunes de la importacion masiva de terceros (clientes, proveedores)
desde Excel: como se convierte cada fila en un registro. Lo propio de cada uno
(columnas, listas) va en su EsquemaImportacion. Sin BD ni red."""

import re
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel, ValidationError, field_validator

from src.core.lector_excel import MensajesExcel, normalizar_texto, texto_celda
from src.core.nit import NIT_IDENTIFICATION_TYPE, nit_check_digit

MAX_FILAS_POR_ARCHIVO = 2000
MAX_BYTES_ARCHIVO = 5 * 1024 * 1024

# Encabezado normalizado -> campo. Ademas de los titulos de la plantilla se
# aceptan variantes comunes, para poder subir un listado propio sin rehacerlo.
VARIANTES_ENCABEZADO = {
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
}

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
LARGO_MAXIMO = {
    "numero_identificacion": 50,
    "nombre": 255,
    "correo_electronico": 150,
    "telefono": 50,
    "direccion": 300,
}

_NUMERO_CON_MILES = re.compile(r"[0-9]{1,3}([.,][0-9]{3})+")
_NIT_CON_DV = re.compile(r"(.+?)-([0-9])")


@dataclass(frozen=True)
class EsquemaImportacion:
    """Que trae el archivo de un tipo de tercero y a que se convierte."""

    # Para los mensajes: "clientes", "proveedores".
    plural: str
    hoja: str
    # Campo -> encabezado de la plantilla, en orden. El * marca los obligatorios.
    columnas_plantilla: dict[str, str]
    crear_request: type[BaseModel]
    variantes: dict[str, str] = field(default_factory=dict)

    @property
    def obligatorias(self) -> tuple[str, ...]:
        return tuple(campo for campo, titulo in self.columnas_plantilla.items() if titulo.endswith("*"))

    @property
    def columnas(self) -> dict[str, str]:
        titulos = {normalizar_texto(self.titulo(campo)): campo for campo in self.columnas_plantilla}
        return {**titulos, **VARIANTES_ENCABEZADO, **self.variantes}

    @property
    def mensajes(self) -> MensajesExcel:
        return MensajesExcel(
            invalido="El archivo no es un Excel válido. Guárdalo como .xlsx y vuelve a subirlo.",
            grande="El archivo es demasiado grande. Divídelo en varios archivos.",
            faltan_columnas=(
                "Al archivo le faltan columnas obligatorias. La primera fila debe tener estos títulos: "
                + ", ".join(self.titulo(campo) for campo in self.obligatorias)
                + "."
            ),
            demasiadas_filas=(
                f"El archivo tiene más de {MAX_FILAS_POR_ARCHIVO} {self.plural}. Divídelo en varios archivos."
            ),
        )

    def titulo(self, campo: str) -> str:
        return self.columnas_plantilla[campo].rstrip(" *")

    def no_esta_en_la_lista(self, campo: str, valor: str) -> str:
        return f'{self.titulo(campo)}: "{valor[:60]}" no está en la lista.'


class CatalogosTercero:
    """Listas de la DIAN que usa un tercero."""

    def por_campo(self) -> dict[str, dict[str, str]]:
        """Campo -> (codigo -> nombre), para las listas de la plantilla."""
        raise NotImplementedError

    def traducir(self, valores: dict[str, str], esquema: EsquemaImportacion) -> list[str]:
        """Cambia en `valores` lo que se escribio por el codigo de la DIAN.
        Devuelve los errores."""
        return self._traducir_listas(valores, esquema, self.por_campo())

    @staticmethod
    def _traducir_listas(
        valores: dict[str, str], esquema: EsquemaImportacion, listas: dict[str, dict[str, str]]
    ) -> list[str]:
        errores = []
        for campo, catalogo in listas.items():
            if not valores[campo]:
                continue
            alias = ALIAS_TIPO_IDENTIFICACION if campo == "tipo_identificacion" else None
            codigo = buscar_codigo(valores[campo], catalogo, alias)
            if codigo is None:
                errores.append(esquema.no_esta_en_la_lista(campo, valores[campo]))
            else:
                valores[campo] = codigo
        return errores


def sin_ceros(codigo: str) -> str:
    return codigo.strip().lower().lstrip("0")


def buscar_codigo(texto: str, catalogo: dict[str, str], alias: dict[str, str] | None = None) -> str | None:
    """Acepta el codigo ("31"), la opcion de la plantilla ("31 - NIT"), el
    nombre ("NIT") o una abreviatura. Excel guarda "01" como el numero 1, por
    eso se comparan los codigos sin ceros a la izquierda."""
    for candidato in (texto, texto.split(" - ")[0]):
        for codigo in catalogo:
            if sin_ceros(codigo) == sin_ceros(candidato):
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
    crudos: dict[str, Any], catalogos: CatalogosTercero, esquema: EsquemaImportacion
) -> tuple[dict[str, str], Any | None, list[str]]:
    """Devuelve (valores leidos, request de creacion o None, errores para el
    usuario). Reune todos los errores de la fila para que se corrijan de una vez."""
    valores = {campo: texto_celda(crudos.get(campo)) for campo in esquema.columnas_plantilla}
    errores = [f"Falta {esquema.titulo(campo).lower()}." for campo in esquema.obligatorias if not valores[campo]]
    errores.extend(catalogos.traducir(valores, esquema))

    if error := _normalizar_identificacion(valores):
        errores.append(error)
    errores.extend(
        f"{esquema.titulo(campo)}: máximo {LARGO_MAXIMO[campo]} caracteres."
        for campo, valor in valores.items()
        if len(valor) > LARGO_MAXIMO.get(campo, len(valor))
    )

    tercero = None
    try:
        tercero = esquema.crear_request(**{campo: valor or None for campo, valor in valores.items()})
    except ValidationError as exc:
        if valores["correo_electronico"] and any("correo_electronico" in e["loc"] for e in exc.errors()):
            errores.append(f'El correo "{valores["correo_electronico"][:60]}" no es válido.')
        elif not errores:
            errores.extend(e["msg"].removeprefix("Value error, ") for e in exc.errors())
    return valores, None if errores else tercero, errores


class ArchivoTercerosRequest(BaseModel):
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


class TerceroDeArchivoResponse(BaseModel):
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
    nuevos: list[TerceroDeArchivoResponse]
    existentes: int
    con_error: list[FilaConErrorResponse]


class ResultadoImportacionResponse(BaseModel):
    importados: int
    existentes: int
    con_error: list[FilaConErrorResponse]
