"""Lectura segura de tablas en archivos .xlsx que suben los tenants.

La primera fila trae los encabezados; las columnas se reconocen por su nombre
(sin importar tildes, mayusculas, asteriscos ni orden). Funcion pura, sin BD
ni red. La usan el reporte de la DIAN y la importacion de clientes.
"""

import re
import unicodedata
import zlib
import zipfile
from xml.parsers import expat
from dataclasses import dataclass
from io import BytesIO
from typing import Any

from openpyxl import load_workbook
from openpyxl.packaging.manifest import Manifest
from openpyxl.xml.constants import ARC_CONTENT_TYPES, SHEET_MAIN_NS, WORKSHEET_TYPE
from openpyxl.xml.functions import fromstring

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


# Una hoja grande se revisa antes de abrirla: openpyxl libera la memoria al
# cerrar cada fila, asi que lo que cuesta es una fila con millones de celdas.
_PREFIJO_HOJAS = "xl/worksheets/"
_MAX_NODOS_SIN_CERRAR_FILA = 5000
_NOMBRE_FILA = f"{SHEET_MAIN_NS} row"
_PROFUNDIDAD_FILA = 3  # worksheet > sheetData > row


@dataclass(frozen=True)
class LimitesExcel:
    """Cuanto puede ocupar descomprimido. `bytes_hoja` solo aplica a las
    hojas, que se leen fila por fila; las demas partes openpyxl las carga
    completas y siempre se quedan en MAX_BYTES_POR_PARTE."""

    bytes_hoja: int = MAX_BYTES_POR_PARTE
    bytes_descomprimidos: int = MAX_BYTES_DESCOMPRIMIDOS


class ExcelInvalido(ValueError):
    """El archivo no es un Excel legible o no trae la tabla esperada."""


# Lo que lanza un zip o un XML danado, cifrado o con un metodo desconocido.
ERRORES_ARCHIVO = (
    zipfile.BadZipFile, zlib.error, expat.ExpatError, SyntaxError,
    KeyError, OSError, EOFError, ValueError, TypeError, RuntimeError,
)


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


def _es_solo_hoja(archivo: zipfile.ZipFile, nombre: str) -> bool:
    """True si el paquete usa esa parte unicamente como hoja. openpyxl ubica
    las demas partes por el manifiesto, no por el nombre: sin esta revision
    unas cadenas compartidas llamadas "sheet1.xml" pasarian por hoja."""
    if not nombre.startswith(_PREFIJO_HOJAS):
        return False
    manifiesto = Manifest.from_tree(fromstring(archivo.read(ARC_CONTENT_TYPES)))
    tipos = {parte.ContentType for parte in manifiesto.Override if parte.PartName.lstrip("/") == nombre}
    return tipos == {WORKSHEET_TYPE}


def _revisar_hoja_grande(archivo: zipfile.ZipFile, nombre: str, max_filas: int, mensajes: MensajesExcel) -> None:
    """Recorre la hoja sin construirla en memoria y corta si tiene
    demasiadas filas o una fila con demasiados nodos."""
    profundidad = nodos = filas = 0

    def abrir(_nombre, _atributos):
        nonlocal profundidad, nodos
        profundidad += 1
        nodos += 1
        if nodos > _MAX_NODOS_SIN_CERRAR_FILA:
            raise ExcelInvalido(mensajes.invalido)

    def cerrar(nombre_nodo):
        nonlocal profundidad, nodos, filas
        if profundidad == _PROFUNDIDAD_FILA and nombre_nodo == _NOMBRE_FILA:
            nodos = 0
            filas += 1
            # Encabezado, filas con datos y algun hueco: se rechaza aqui, sin
            # esperar a que openpyxl lea la hoja completa.
            if filas > 1 + max_filas + MAX_FILAS_VACIAS_SEGUIDAS:
                raise ExcelInvalido(mensajes.demasiadas_filas)
        profundidad -= 1

    lector = expat.ParserCreate(namespace_separator=" ")
    lector.StartElementHandler = abrir
    lector.EndElementHandler = cerrar
    with archivo.open(nombre) as hoja:
        lector.ParseFile(hoja)


def _validar_tamano_descomprimido(
    contenido: bytes, mensajes: MensajesExcel, limites: LimitesExcel, max_filas: int
) -> None:
    """Rechaza el zip si lo que declara descomprimido excede los limites.
    El tamano declarado es una cota firme: zipfile corta la lectura en
    file_size y falla el CRC si el contenido real es mayor."""
    try:
        with zipfile.ZipFile(BytesIO(contenido)) as archivo:
            partes = archivo.infolist()
            _validar_partes(partes, mensajes, limites)
            nombres = [parte.filename for parte in partes]
            # Lo que openpyxl carga completo conserva su tope total de siempre.
            if sum(p.file_size for p in partes if p.file_size <= MAX_BYTES_POR_PARTE) > MAX_BYTES_DESCOMPRIMIDOS:
                raise ExcelInvalido(mensajes.grande)
            for parte in partes:
                if parte.file_size <= MAX_BYTES_POR_PARTE:
                    continue
                if nombres.count(parte.filename) > 1 or not _es_solo_hoja(archivo, parte.filename):
                    raise ExcelInvalido(mensajes.grande)
                _revisar_hoja_grande(archivo, parte.filename, max_filas, mensajes)
    except ExcelInvalido:
        raise
    except ERRORES_ARCHIVO as exc:
        raise ExcelInvalido(mensajes.invalido) from exc


def _validar_partes(partes: list[zipfile.ZipInfo], mensajes: MensajesExcel, limites: LimitesExcel) -> None:
    if len(partes) > MAX_PARTES_ZIP:
        raise ExcelInvalido(mensajes.invalido)
    total = 0
    for parte in partes:
        total += parte.file_size
        if parte.file_size > limites.bytes_hoja or total > limites.bytes_descomprimidos:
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
    limites: LimitesExcel = LimitesExcel(),
) -> list[FilaExcel]:
    """`columnas` va de encabezado normalizado a nombre de campo. Lee la hoja
    `hoja_preferida` si existe; si no, la primera."""
    _validar_tamano_descomprimido(contenido, mensajes, limites, max_filas)
    try:
        libro = load_workbook(BytesIO(contenido), read_only=True, data_only=True, keep_links=False)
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
