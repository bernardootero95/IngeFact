"""PDF de una cotizacion. Comparte bloques y estilos con las
representaciones de documentos DIAN, pero no lleva CUFE, QR ni resolucion y
dice expresamente que no es una factura."""

from sqlalchemy.orm import Session

from src.core.legal import PIE_SOFTWARE_DOCUMENTO
from src.core.logo_empresa import render_logo_html
from src.core.pdf_render import escapado, render_pdf
from src.core.representacion_pdf_common import (
    CSS,
    MONEDA,
    agrupar_impuestos,
    cargar_catalogos_comunes,
    formatear_cop,
    monto_en_letras,
    render_adquiriente_html,
    render_emisor_html,
    render_filas_lineas,
)
from src.infrastructure.db.models import Cotizacion, Empresa

FORMATO_FECHA = "%d/%m/%Y"


def _bloque_texto(titulo: str, texto: str | None) -> str:
    """`texto` ya viene escapado."""
    if not texto:
        return ""
    return f"""
    <div class="cufe">
      <p class="label"><strong>{titulo}:</strong></p>
      <p style="white-space: pre-line;">{texto}</p>
    </div>
    """


def construir_html_cotizacion(db: Session, cotizacion: Cotizacion) -> str:
    empresa = db.get(Empresa, cotizacion.empresa_id)
    catalogos = cargar_catalogos_comunes(db)
    impuestos = agrupar_impuestos(cotizacion.lineas, catalogos["tributos"])
    # Antes de escapar: el logo son bytes del modelo real.
    logo_html = render_logo_html(empresa)
    cliente = escapado(cotizacion.cliente)
    empresa, cotizacion = escapado(empresa), escapado(cotizacion)
    filas_impuestos = "".join(
        f'<div class="fila"><span>{imp["label"]}</span><span>{formatear_cop(imp["monto"])}</span></div>'
        for imp in impuestos
    )

    return f"""
    <html>
    <head>
    <meta charset="utf-8" />
    <style>{CSS}</style>
    </head>
    <body>
      <div class="encabezado">
        <div class="encabezado-titulo">
          {logo_html}
          <h1>Cotización No. {cotizacion.numero_completo}</h1>
        </div>
        <div class="encabezado-datos">
          <p><strong>Fecha:</strong> {cotizacion.fecha.strftime(FORMATO_FECHA)}</p>
          <p><strong>Válida hasta:</strong> {cotizacion.valida_hasta.strftime(FORMATO_FECHA)}</p>
          <p><strong>Moneda:</strong> {MONEDA}</p>
        </div>
      </div>

      <div class="partes">
        {render_emisor_html(empresa, catalogos, label="De")}
        {render_adquiriente_html(cliente, catalogos, label="Para")}
      </div>

      <table>
        <thead>
          <tr>
            <th>Cód</th><th>Descripción</th><th>Cant.</th><th>Precio Unit.</th>
            <th>Subtotal</th><th>Impuesto</th><th>Total</th>
          </tr>
        </thead>
        <tbody>
          {render_filas_lineas(cotizacion.lineas)}
        </tbody>
      </table>

      <div class="resumen">
        <div class="son">
          <p class="label">Son</p>
          <p>{monto_en_letras(float(cotizacion.total))}</p>
        </div>
        <div class="detalle">
          <p class="label">Resumen</p>
          <div class="fila"><span>Subtotal</span><span>{formatear_cop(float(cotizacion.subtotal))}</span></div>
          {filas_impuestos}
          <div class="fila-total"><span>Total</span><span>{formatear_cop(float(cotizacion.total))} {MONEDA}</span></div>
        </div>
      </div>

      {_bloque_texto("Condiciones", cotizacion.condiciones)}
      {_bloque_texto("Notas", cotizacion.notas)}

      <div class="pie">
        <p>Este documento es una cotización. No es una factura de venta ni la reemplaza.</p>
        <p>{PIE_SOFTWARE_DOCUMENTO}</p>
      </div>
    </body>
    </html>
    """


def generar_pdf_cotizacion(db: Session, cotizacion: Cotizacion) -> bytes:
    return render_pdf(construir_html_cotizacion(db, cotizacion))
