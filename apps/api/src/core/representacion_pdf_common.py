"""Piezas compartidas entre los generadores de PDF de representacion
grafica (Factura, Nota Credito, Nota Debito) -- formatters, resolucion de
catalogos, y los bloques de Emisor/Adquiriente, que son identicos entre
los 3 tipos de documento (misma Empresa, mismo modelo Cliente)."""

from datetime import datetime

from num2words import num2words

from src.application.reference_table_service import ReferenceTableService
from src.core.tiempo import ZONA_HORARIA_COLOMBIA
from src.domain.cantidad import formatear_cantidad

MONEDA = "COP"

# Codigo DIAN de "responsabilidad de IVA" del adquiriente -- no viene de un
# catalogo sincronizado de Alegra (son solo 2 valores fijos post-reforma
# tributaria), mismo mapa fijo que ya usa SeccionCliente.jsx en el frontend.
REGIMEN_FISCAL_LABELS = {"48": "Responsable de IVA", "49": "No responsable de IVA"}

# Codigo "generico" del catalogo responsabilidades_fiscales cuyo valor real
# es literalmente "No aplica - Otros" -- no aporta informacion, se omite en
# vez de mostrarlo (a diferencia de un codigo real como "Gran contribuyente").
CODIGO_RESPONSABILIDAD_FISCAL_NO_APLICA = "R-99-PN"

# Paleta oficial de IngeFact (apps/user/tailwind.config.js) -- el PDF no usa
# Tailwind, se referencian los mismos hex a mano para no salirse de la
# paleta (ej. no usar azules/verdes genericos que no son parte del diseno).
COLOR_BRAND_50 = "#EAF5E9"
COLOR_BRAND_400 = "#3D9E3A"
COLOR_BRAND_600 = "#1E7A1B"
COLOR_NEUTRAL_50 = "#F7F8F9"
COLOR_NEUTRAL_100 = "#EEEEF0"
COLOR_NEUTRAL_500 = "#6B6E7A"
COLOR_NEUTRAL_800 = "#1A1C23"

CSS = f"""
  @page {{ size: A4; margin: 1.5cm; }}
  body {{ font-family: Helvetica, Arial, sans-serif; font-size: 10px; color: {COLOR_NEUTRAL_800}; }}
  h1 {{ font-size: 13px; margin: 0; }}
  .encabezado {{ display: flex; justify-content: space-between; border-bottom: 1px solid {COLOR_NEUTRAL_100}; padding-bottom: 8px; margin-bottom: 8px; }}
  .encabezado-titulo {{ display: flex; align-items: center; gap: 12px; }}
  .logo {{ max-height: 60px; max-width: 160px; }}
  .encabezado-datos {{ text-align: right; font-size: 9px; color: {COLOR_NEUTRAL_500}; }}
  .afectado {{ background: {COLOR_BRAND_50}; border: 1px solid {COLOR_BRAND_400}; border-radius: 4px; padding: 8px; margin-bottom: 10px; }}
  .afectado .label {{ font-size: 8px; font-weight: bold; color: {COLOR_BRAND_600}; text-transform: uppercase; margin-bottom: 3px; }}
  .partes {{ display: flex; gap: 16px; border-bottom: 1px solid {COLOR_NEUTRAL_100}; padding-bottom: 10px; margin-bottom: 10px; }}
  .parte {{ flex: 1; }}
  .parte .label {{ font-size: 8px; font-weight: bold; color: {COLOR_NEUTRAL_500}; text-transform: uppercase; margin-bottom: 3px; }}
  .qr {{ width: 90px; height: 90px; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 9px; margin-bottom: 10px; }}
  th, td {{ border: 1px solid {COLOR_NEUTRAL_100}; padding: 4px 6px; text-align: left; }}
  th {{ background: {COLOR_NEUTRAL_50}; text-transform: uppercase; color: {COLOR_NEUTRAL_500}; }}
  .num {{ text-align: right; }}
  .total-linea {{ font-weight: bold; }}
  .resumen {{ display: flex; justify-content: space-between; gap: 16px; margin-bottom: 10px; }}
  .son {{ flex: 1; background: {COLOR_NEUTRAL_50}; border: 1px solid {COLOR_NEUTRAL_100}; border-radius: 4px; padding: 8px; }}
  .detalle {{ width: 220px; background: {COLOR_BRAND_50}; border: 1px solid {COLOR_BRAND_400}; border-radius: 4px; padding: 8px; }}
  .fila {{ display: flex; justify-content: space-between; }}
  .fila-total {{ display: flex; justify-content: space-between; font-weight: bold; font-size: 11px; border-top: 1px solid {COLOR_BRAND_400}; padding-top: 4px; margin-top: 4px; }}
  .cufe {{ font-size: 9px; margin-bottom: 10px; }}
  .mono {{ font-family: monospace; word-break: break-all; }}
  .firma {{ font-size: 8px; color: {COLOR_NEUTRAL_500}; border-top: 1px solid {COLOR_NEUTRAL_100}; padding-top: 8px; margin-bottom: 10px; }}
  .pie {{ font-size: 7px; color: {COLOR_NEUTRAL_500}; text-align: center; border-top: 1px solid {COLOR_NEUTRAL_100}; padding-top: 8px; }}
"""


def formatear_cop(valor: float) -> str:
    return f"${valor:,.0f}".replace(",", ".")


def monto_en_letras(total: float) -> str:
    entero = int(round(total))
    return f"{num2words(entero, lang='es').upper()} PESOS"


def nombre_catalogo(registros, code: str | None) -> str | None:
    if not code:
        return None
    return next((r.value for r in registros if r.code == code), code)


def nombre_regimen_fiscal(code: str | None) -> str | None:
    if not code:
        return None
    return REGIMEN_FISCAL_LABELS.get(code, code)


def nombre_responsabilidad_fiscal(registros, code: str | None) -> str | None:
    """None si no hay codigo o si es el generico "No aplica - Otros" -- ese
    valor no aporta nada, se omite la fila en vez de mostrarlo (a diferencia
    de un codigo real como Gran contribuyente/Autorretenedor/etc.)."""
    if not code or code == CODIGO_RESPONSABILIDAD_FISCAL_NO_APLICA:
        return None
    return nombre_catalogo(registros, code)


def formatear_fecha_hora(dt: datetime | None) -> str:
    """`dt` es un datetime aware en UTC (fecha_envio/fecha_respuesta, ver
    los modelos) -- se convierte a hora de Colombia antes de formatear.
    Sin esto, la representacion grafica mostraba la hora UTC cruda (ej.
    20:38 en vez de las 15:38 que muestra la propia representacion de la
    DIAN para el mismo documento, hallazgo real comparando ambos PDF)."""
    if dt is None:
        return "-"
    return dt.astimezone(ZONA_HORARIA_COLOMBIA).strftime("%d/%m/%Y %H:%M:%S")


def agrupar_impuestos(lineas, tributos) -> list[dict]:
    grupos: dict[str, dict] = {}
    for linea in lineas:
        if not linea.tributo or float(linea.impuesto_linea) <= 0:
            continue
        key = f"{linea.tributo}-{linea.tarifa_impuesto}"
        nombre_tributo = nombre_catalogo(tributos, linea.tributo)
        if key in grupos:
            grupos[key]["monto"] += float(linea.impuesto_linea)
        else:
            grupos[key] = {"label": f"{nombre_tributo} {linea.tarifa_impuesto}%", "monto": float(linea.impuesto_linea)}
    return list(grupos.values())


def cargar_catalogos_comunes(db) -> dict:
    """Los catalogos que Emisor/Adquiriente/impuestos necesitan siempre --
    centralizado para no repetir 6 llamadas a ReferenceTableService en cada
    generador de PDF."""
    tabla_ref = ReferenceTableService(db)
    return {
        "departamentos": tabla_ref.listar("departamentos"),
        "municipios": tabla_ref.listar("municipios"),
        "tipos_identificacion": tabla_ref.listar("tipos_identificacion"),
        "tipos_organizacion": tabla_ref.listar("tipos_organizacion"),
        "responsabilidades_fiscales": tabla_ref.listar("responsabilidades_fiscales"),
        "tributos": tabla_ref.listar("tributos"),
    }


def render_filas_lineas(lineas) -> str:
    return "".join(
        f"""
        <tr>
          <td>{linea.codigo or "-"}</td>
          <td>{linea.descripcion}</td>
          <td class="num">{formatear_cantidad(linea.cantidad)}</td>
          <td class="num">{formatear_cop(float(linea.precio_unitario))}</td>
          <td class="num">{formatear_cop(float(linea.subtotal_linea))}</td>
          <td class="num">{formatear_cop(float(linea.impuesto_linea))}</td>
          <td class="num total-linea">{formatear_cop(float(linea.total_linea))}</td>
        </tr>
        """
        for linea in lineas
    )


def _render_nombres_emisor(empresa) -> str:
    """Nombre comercial (si existe y no es igual a la razon social) en negrita
    y la razon social debajo; si no, solo la razon social."""
    comercial = empresa.nombre_comercial
    if comercial and comercial.strip().casefold() != empresa.razon_social.strip().casefold():
        return f"<p><strong>{comercial}</strong></p><p>{empresa.razon_social}</p>"
    return f"<p><strong>{empresa.razon_social}</strong></p>"


def render_emisor_html(empresa, catalogos: dict, label: str = "Emisor") -> str:
    departamento_nombre = nombre_catalogo(catalogos["departamentos"], empresa.departamento)
    municipio_nombre = nombre_catalogo(catalogos["municipios"], empresa.municipio)
    tipo_organizacion_nombre = nombre_catalogo(catalogos["tipos_organizacion"], empresa.tipo_organizacion)
    responsabilidad_fiscal_nombre = nombre_responsabilidad_fiscal(catalogos["responsabilidades_fiscales"], empresa.regimen)
    regimen_fiscal_nombre = nombre_regimen_fiscal(empresa.regimen_fiscal)

    return f"""
    <div class="parte">
      <p class="label">{label}</p>
      {_render_nombres_emisor(empresa)}
      <p>NIT {empresa.numero_identificacion}-{empresa.digito_verificacion}</p>
      {f"<p>{empresa.direccion}</p>" if empresa.direccion else ""}
      {f"<p>Tel: {empresa.telefono}</p>" if empresa.telefono else ""}
      {f"<p>{empresa.correo_electronico}</p>" if empresa.correo_electronico else ""}
      <p>{", ".join(filter(None, [departamento_nombre, municipio_nombre, "Colombia"]))}</p>
      {f"<p>{tipo_organizacion_nombre}</p>" if tipo_organizacion_nombre else ""}
      {f"<p>{regimen_fiscal_nombre}</p>" if regimen_fiscal_nombre else ""}
      {f"<p>{responsabilidad_fiscal_nombre}</p>" if responsabilidad_fiscal_nombre else ""}
    </div>
    """


def render_adquiriente_html(cliente, catalogos: dict, label: str = "Adquiriente") -> str:
    tipo_identificacion_nombre = nombre_catalogo(catalogos["tipos_identificacion"], cliente.tipo_identificacion)
    tipo_organizacion_nombre = nombre_catalogo(catalogos["tipos_organizacion"], cliente.tipo_organizacion)
    responsabilidad_fiscal_nombre = nombre_responsabilidad_fiscal(catalogos["responsabilidades_fiscales"], cliente.regimen)
    regimen_fiscal_nombre = nombre_regimen_fiscal(cliente.regimen_fiscal)
    responsabilidad_tributaria_nombre = nombre_catalogo(catalogos["tributos"], cliente.tributo) if cliente.tributo else None

    return f"""
    <div class="parte">
      <p class="label">{label}</p>
      <p><strong>{cliente.nombre}</strong></p>
      <p>{tipo_identificacion_nombre} {cliente.numero_identificacion}{f"-{cliente.digito_verificacion}" if cliente.digito_verificacion else ""}</p>
      {f"<p>{cliente.correo_electronico}</p>" if cliente.correo_electronico else ""}
      {f"<p>Tel: {cliente.telefono}</p>" if cliente.telefono else ""}
      {f"<p>{tipo_organizacion_nombre}</p>" if tipo_organizacion_nombre else ""}
      {f"<p>{regimen_fiscal_nombre}</p>" if regimen_fiscal_nombre else ""}
      {f"<p>{responsabilidad_fiscal_nombre}</p>" if responsabilidad_fiscal_nombre else ""}
      {f"<p>{responsabilidad_tributaria_nombre}</p>" if responsabilidad_tributaria_nombre else ""}
    </div>
    """
