"""Saca el Excel del .zip en el que lo entrega el portal de la DIAN.

Funcion pura, sin BD ni red. Un .xlsx tambien es un zip: se distinguen por su
contenido, no por la extension, asi que un archivo renombrado igual funciona.
"""

import zipfile
from io import BytesIO

from openpyxl.xml.constants import ARC_CONTENT_TYPES

from src.core.lector_excel import ERRORES_ARCHIVO, ExcelInvalido, MensajesExcel

MAX_ARCHIVOS_ZIP = 100
_CIFRADO = 0x1
_CARPETA_MAC = "__MACOSX/"

MENSAJE_SIN_EXCEL = "El comprimido no trae ningún Excel (.xlsx). Sube el archivo tal como lo descargas de la DIAN."
MENSAJE_VARIOS_EXCEL = "El comprimido trae varios archivos de Excel. Sube uno por uno."
MENSAJE_CON_CLAVE = "El comprimido tiene contraseña. Extrae el Excel y súbelo directamente."


def extraer_excel(contenido: bytes, *, max_bytes: int, mensajes: MensajesExcel) -> bytes:
    """Devuelve el Excel que trae el zip, o `contenido` sin cambios si ya es
    un Excel. `max_bytes` limita lo que se descomprime en memoria."""
    try:
        with zipfile.ZipFile(BytesIO(contenido)) as archivo:
            partes = archivo.infolist()
            if any(p.filename == ARC_CONTENT_TYPES for p in partes):
                return contenido
            if len(partes) > MAX_ARCHIVOS_ZIP:
                raise ExcelInvalido(mensajes.invalido)
            excel = _unico_excel(partes)
            if excel.file_size > max_bytes:
                raise ExcelInvalido(mensajes.grande)
            return archivo.read(excel)
    except ExcelInvalido:
        raise
    except ERRORES_ARCHIVO as exc:
        raise ExcelInvalido(mensajes.invalido) from exc


def _unico_excel(partes: list[zipfile.ZipInfo]) -> zipfile.ZipInfo:
    libros = [
        p for p in partes if p.filename.lower().endswith(".xlsx") and not p.filename.startswith(_CARPETA_MAC)
    ]
    if not libros:
        raise ExcelInvalido(MENSAJE_SIN_EXCEL)
    if len(libros) > 1:
        raise ExcelInvalido(MENSAJE_VARIOS_EXCEL)
    if libros[0].flag_bits & _CIFRADO:
        raise ExcelInvalido(MENSAJE_CON_CLAVE)
    return libros[0]
