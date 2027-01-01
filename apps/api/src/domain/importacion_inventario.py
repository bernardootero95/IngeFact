"""Carga de las existencias iniciales desde Excel: que trae cada fila. Sin BD
ni red."""

import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any

from pydantic import BaseModel, ValidationError

from src.core.lector_excel import MensajesExcel, normalizar_texto, texto_celda
from src.domain.inventario import IniciarExistenciaRequest

MAX_FILAS_INVENTARIO = 2000
HOJA_INVENTARIO = "Existencias"

COLUMNAS_PLANTILLA = {
    "codigo": "Código *",
    "nombre": "Producto",
    "cantidad": "Existencia *",
    "costo_unitario": "Costo por unidad *",
    "minima": "Avisar cuando queden",
}
OBLIGATORIAS = tuple(campo for campo, titulo in COLUMNAS_PLANTILLA.items() if titulo.endswith("*"))


def titulo(campo: str) -> str:
    return COLUMNAS_PLANTILLA[campo].rstrip(" *")


COLUMNAS = {normalizar_texto(titulo(campo)): campo for campo in COLUMNAS_PLANTILLA} | {
    "codigo interno": "codigo",
    "nombre": "nombre",
    "cantidad": "cantidad",
    "existencias": "cantidad",
    "costo": "costo_unitario",
    "costo unitario": "costo_unitario",
    "minimo": "minima",
    "existencia minima": "minima",
}
MENSAJES = MensajesExcel(
    invalido="El archivo no es un Excel válido. Guárdalo como .xlsx y vuelve a subirlo.",
    grande="El archivo es demasiado grande. Divídelo en varios archivos.",
    faltan_columnas=(
        "Al archivo le faltan columnas obligatorias. La primera fila debe tener estos títulos: "
        + ", ".join(titulo(campo) for campo in OBLIGATORIAS)
        + "."
    ),
    demasiadas_filas=f"El archivo tiene más de {MAX_FILAS_INVENTARIO} productos. Divídelo en varios archivos.",
)

_MILES_CON_PUNTO = re.compile(r"-?\d{1,3}(\.\d{3})+(,\d+)?")


def leer_numero(valor: Any) -> Decimal | None:
    """Numero de Excel, o escrito como texto al estilo colombiano: "1.200,50".
    None si la celda esta vacia; InvalidOperation si no es un numero."""
    if isinstance(valor, bool):
        raise InvalidOperation
    if isinstance(valor, int | float):
        return Decimal(str(valor))
    texto = re.sub(r"[\s$]", "", str(valor or ""))
    if not texto:
        return None
    if _MILES_CON_PUNTO.fullmatch(texto):
        texto = texto.replace(".", "")
    return Decimal(texto.replace(",", "."))


@dataclass(frozen=True)
class FilaInventario:
    codigo: str
    nombre: str
    # Sin existencia ni costo: una fila de la plantilla que no se lleno.
    vacia: bool
    datos: IniciarExistenciaRequest | None
    errores: list[str]


def interpretar_fila(valores: dict[str, Any]) -> FilaInventario:
    codigo, nombre = texto_celda(valores.get("codigo")), texto_celda(valores.get("nombre"))
    numeros: dict[str, Decimal | None] = {}
    errores = [] if codigo else ["Falta código."]
    for campo in ("cantidad", "costo_unitario", "minima"):
        try:
            numeros[campo] = leer_numero(valores.get(campo))
        except InvalidOperation:
            errores.append(f"{titulo(campo)}: escribe solo el número.")
    vacia = not any(texto_celda(valores.get(campo)) for campo in ("cantidad", "costo_unitario"))
    if vacia:
        return FilaInventario(codigo, nombre, True, None, [])
    errores.extend(
        f"Falta {titulo(campo).lower()}."
        for campo in ("cantidad", "costo_unitario")
        if campo in numeros and numeros[campo] is None
    )
    if errores:
        return FilaInventario(codigo, nombre, False, None, errores)
    try:
        return FilaInventario(codigo, nombre, False, IniciarExistenciaRequest(**numeros), [])
    except ValidationError as exc:
        campos = {str(e["loc"][0]) for e in exc.errors()}
        return FilaInventario(
            codigo, nombre, False, None,
            [f"{titulo(c)}: debe ser un número mayor o igual a 0." for c in COLUMNAS_PLANTILLA if c in campos],
        )


class FilaInventarioConError(BaseModel):
    fila: int
    codigo: str
    nombre: str
    errores: list[str]


class ExistenciaDeArchivo(BaseModel):
    fila: int
    codigo: str
    nombre: str
    cantidad: float
    costo_unitario: float
    minima: float | None


class RevisionInventarioResponse(BaseModel):
    total_filas: int
    nuevos: list[ExistenciaDeArchivo]
    valor_total: float
    # Ya manejan existencias: se corrigen con un ajuste, no con el archivo.
    existentes: int
    sin_llenar: int
    con_error: list[FilaInventarioConError]


class ResultadoInventarioResponse(BaseModel):
    importados: int
    existentes: int
    sin_llenar: int
    con_error: list[FilaInventarioConError]
