"""Lectura segura de tablas en archivos .xlsx que suben los tenants.

La primera fila trae los encabezados; las columnas se reconocen por su nombre
(sin importar tildes, mayusculas, asteriscos ni orden). Funcion pura, sin BD
ni red. La usan el reporte de la DIAN y la importacion de clientes.
"""

import re
import unicodedata
import zipfile
from dataclasses import dataclass
from io import BytesIO
from typing import Any

from openpyxl import load_workbook

# Limites de lectura independientes de lo que el archivo declare: openpyxl
# rellena las filas y columnas que faltan hasta la dimension declarada por la
# hoja, asi que un archivo de pocos KB con <dimension ref="A1:XFD1048576">
# costaba minutos de CPU (auditoria de seguridad run-1).
MAX_COLUMNAS_ENCABEZADO = 100
MAX_FILAS_VACIAS_SEGUIDAS = 100

# Limites del zip antes de abrirlo: openpyxl carga completas las cadenas
# compartidas, asi que un archivo de pocos cientos de KB que se descomprime en
# cientos de MB consumia minutos de CPU y GB de memoria (run-2). Un reporte
# real de 5.000 filas ocupa unos pocos MB de XML. Los limites aplican a TODAS
# las partes: openpyxl ubica las cadenas compartidas por [Content_Types].xml,
# no por el nombre del archivo, asi que filtrar por nombre no sirve.
MAX_PARTES_ZIP = 100
MAX_BYTES_POR_PARTE = 6 * 1024 * 1024
MAX_BYTES_DESCOMPRIMIDOS = 12 * 1024 * 1024
MAX_RAZON_COMPRESION = 100
_MINIMO_PARA_RAZON = 1024 * 1024


class ExcelInvalido(ValueError):
    """El archivo no es un Excel legible o no trae la tabla esperada."""


@dataclass(frozen=True)
class MensajesExcel:
    """Textos para el usuario, propios de cada tipo de archivo."""

    invalido: str
    grande: str
    faltan_columnas: str
    demasiadas_filas: str


@dataclass(frozen=True)
class FilaExcel:
    # Numero de fila tal como se ve en Excel.
    numero: int
    valores: dict[str, Any]


def normalizar_texto(valor) -> str:
    """Minusculas, sin tildes y sin espacios repetidos."""
    texto = unicodedata.normalize("NFKD", str(valor or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", texto).strip().lower()


def texto_celda(valor) -> str:
    if valor is None:
        return ""
    if isinstance(valor, float) and valor.is_integer():
        return str(int(valor))
    return str(valor).strip()


def _validar_tamano_descomprimido(contenido: bytes, mensajes: MensajesExcel) -> None:
    """Rechaza el zip si lo que declara descomprimido excede los limites.
    El tamano declarado es una cota firme: zipfile corta la lectura en
    file_size y falla el CRC si el contenido real es mayor."""
    try:
        with zipfile.ZipFile(BytesIO(contenido)) as archivo:
            partes = archivo.infolist()
    except (zipfile.BadZipFile, OSError, ValueError) as exc:
        raise ExcelInvalido(mensajes.invalido) from exc
    if len(partes) > MAX_PARTES_ZIP:
        raise ExcelInvalido(mensajes.invalido)
    total = 0
    for parte in partes:
        total += parte.file_size
        if parte.file_size > MAX_BYTES_POR_PARTE or total > MAX_BYTES_DESCOMPRIMIDOS:
            raise ExcelInvalido(mensajes.grande)
        if parte.file_size > _MINIMO_PARA_RAZON and parte.file_size > MAX_RAZON_COMPRESION * max(parte.compress_size, 1):
            raise ExcelInvalido(mensajes.invalido)


def _posiciones(encabezados, columnas: dict[str, str]) -> dict[str, int]:
    posiciones: dict[str, int] = {}
    for i, valor in enumerate(encabezados):
        campo = columnas.get(normalizar_texto(str(valor or "").replace("*", "")))
        if campo:
            posiciones[campo] = i
    return posiciones


def leer_tabla_excel(
    contenido: bytes,
    *,
    columnas: dict[str, str],
    obligatorias: tuple[str, ...],
    mensajes: MensajesExcel,
    max_filas: int,
    hoja_preferida: str | None = None,
) -> list[FilaExcel]:
    """`columnas` va de encabezado normalizado a nombre de campo. Lee la hoja
    `hoja_preferida` si existe; si no, la primera."""
    _validar_tamano_descomprimido(contenido, mensajes)
    try:
        libro = load_workbook(BytesIO(contenido), read_only=True, data_only=True)
    except (zipfile.BadZipFile, KeyError, OSError, ValueError) as exc:
        raise ExcelInvalido(mensajes.invalido) from exc

    try:
        if not libro.worksheets:
            raise ExcelInvalido(mensajes.invalido)
        hoja = next((h for h in libro.worksheets if h.title == hoja_preferida), libro.worksheets[0])
        encabezados = next(
            hoja.iter_rows(min_row=1, max_row=1, max_col=MAX_COLUMNAS_ENCABEZADO, values_only=True), None
        )
        if not encabezados:
            raise ExcelInvalido("El archivo está vacío.")
        posiciones = _posiciones(encabezados, columnas)
        if any(campo not in posiciones for campo in obligatorias):
            raise ExcelInvalido(mensajes.faltan_columnas)

        # Solo se leen las columnas que se usan y como mucho max_filas filas
        # con datos (mas los huecos permitidos): el costo ya no depende de la
        # dimension que declare el archivo.
        ultima_fila = 1 + max_filas * 2
        filas = hoja.iter_rows(
            min_row=2, max_row=ultima_fila, max_col=max(posiciones.values()) + 1, values_only=True
        )
        resultado: list[FilaExcel] = []
        vacias_seguidas = 0
        leidas = 0
        for numero, fila in enumerate(filas, start=2):
            leidas += 1
            if not any(v not in (None, "") for v in fila):
                vacias_seguidas += 1
                if vacias_seguidas > MAX_FILAS_VACIAS_SEGUIDAS:
                    break
                continue
            vacias_seguidas = 0
            if len(resultado) >= max_filas:
                raise ExcelInvalido(mensajes.demasiadas_filas)
            resultado.append(
                FilaExcel(numero, {campo: fila[i] if i < len(fila) else None for campo, i in posiciones.items()})
            )
        else:
            # Se agoto el tope de lectura sin llegar al final declarado: no se
            # descartan filas en silencio.
            if leidas >= ultima_fila - 1 and (hoja.max_row or 0) > ultima_fila:
                raise ExcelInvalido(mensajes.demasiadas_filas)
        return resultado
    finally:
        libro.close()
