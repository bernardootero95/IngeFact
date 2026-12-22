"""Lectura del reporte de documentos que descarga el tenant del portal de la
DIAN (Facturando Electronicamente > Documentos > Exportar Excel).

Se usa en la carga masiva de Facturas Recibidas: del reporte solo salen los
CUFE candidatos; los datos reales de cada factura se vuelven a leer de la
DIAN (via Alegra) antes de registrarla. Funcion pura, sin BD ni red.

Las columnas se reconocen por su nombre (sin importar tildes, mayusculas ni
orden), para no depender del orden en que el portal las exporte.
"""

from dataclasses import dataclass

from src.core.excel_en_zip import extraer_excel
from src.core.lector_excel import ExcelInvalido, LimitesExcel, MensajesExcel, leer_tabla_excel, normalizar_texto, texto_celda

__all__ = ["FilaReporteDian", "ReporteDianInvalido", "normalizar_texto", "parsear_reporte_dian"]

_MB = 1024 * 1024
# Un reporte real de 20.000 filas ocupa ~5 MB y se descomprime en ~32 MB, casi
# todo en la hoja (medido en 145 reportes: 1,6 KB de XML por fila).
MAX_FILAS = 20000
MAX_BYTES_EXCEL_REPORTE = 8 * _MB
LIMITES = LimitesExcel(bytes_hoja=40 * _MB, bytes_descomprimidos=48 * _MB)
MENSAJES = MensajesExcel(
    invalido="El archivo no es un Excel válido. Descarga de nuevo el reporte de la DIAN.",
    grande="El archivo es demasiado grande. Descarga el reporte por un rango de fechas más corto.",
    faltan_columnas=(
        "Este archivo no parece el reporte de documentos de la DIAN: faltan columnas como "
        "\"Tipo de documento\", \"CUFE/CUDE\", \"NIT Receptor\", \"Forma de Pago\" o \"Grupo\"."
    ),
    demasiadas_filas=f"El reporte tiene más de {MAX_FILAS // 1000}.000 filas. Descárgalo por un rango de fechas más corto.",
)

# Encabezado normalizado -> campo de FilaReporteDian.
COLUMNAS = {
    "tipo de documento": "tipo_documento",
    "cufe/cude": "cufe",
    "folio": "folio",
    "prefijo": "prefijo",
    "forma de pago": "forma_pago",
    "fecha emision": "fecha_emision",
    "nit emisor": "nit_emisor",
    "nombre emisor": "nombre_emisor",
    "nit receptor": "nit_receptor",
    "total": "total",
    "estado": "estado",
    "grupo": "grupo",
}
COLUMNAS_OBLIGATORIAS = ("tipo_documento", "cufe", "nit_receptor", "forma_pago", "grupo")


class ReporteDianInvalido(ValueError):
    """El archivo no es un reporte de documentos de la DIAN legible."""


@dataclass(frozen=True)
class FilaReporteDian:
    tipo_documento: str
    cufe: str
    folio: str
    prefijo: str
    forma_pago: str
    fecha_emision: str
    nit_emisor: str
    nombre_emisor: str
    nit_receptor: str
    total: float | None
    estado: str
    grupo: str


def _numero(valor) -> float | None:
    if valor is None or valor == "":
        return None
    try:
        return float(valor)
    except (TypeError, ValueError):
        return None


def parsear_reporte_dian(contenido: bytes) -> list[FilaReporteDian]:
    """Acepta el .zip que entrega el portal o el Excel que trae adentro."""
    try:
        contenido = extraer_excel(contenido, max_bytes=MAX_BYTES_EXCEL_REPORTE, mensajes=MENSAJES)
        filas = leer_tabla_excel(
            contenido,
            columnas=COLUMNAS,
            obligatorias=COLUMNAS_OBLIGATORIAS,
            mensajes=MENSAJES,
            max_filas=MAX_FILAS,
            limites=LIMITES,
        )
    except ExcelInvalido as exc:
        raise ReporteDianInvalido(str(exc)) from exc

    textos = [campo for campo in COLUMNAS.values() if campo != "total"]
    return [
        FilaReporteDian(
            total=_numero(fila.valores.get("total")),
            **{campo: texto_celda(fila.valores.get(campo)) for campo in textos},
        )
        for fila in filas
    ]
