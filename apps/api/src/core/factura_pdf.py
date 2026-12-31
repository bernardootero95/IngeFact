"""Genera la representacion grafica de una Factura como PDF, para adjuntar
al correo que se le envia al cliente -- mismo contenido que
InvoiceRepresentationPage.jsx (apps/user), reconstruido en HTML/CSS del
lado del backend con WeasyPrint (decision: no reusar la pagina React via
navegador headless, para no agregar esa dependencia mas pesada)."""

from sqlalchemy.orm import Session

from src.application.reference_table_service import ReferenceTableService
from src.application.resolucion_dian_service import ResolucionDianService
from src.core.legal import PIE_SOFTWARE_DOCUMENTO
from src.core.logo_empresa import render_logo_html
from src.core.pdf_render import escapado, render_pdf
from src.core.qr_utils import generar_qr_png_base64
from src.core.representacion_pdf_common import (
    CSS,
    agrupar_impuestos,
    cargar_catalogos_comunes,
    formatear_cop,
    formatear_fecha_hora,
    monto_en_letras,
    nombre_catalogo,
    render_adquiriente_html,
    render_emisor_html,
    render_filas_lineas,
)
from src.infrastructure.db.models import Empresa, Factura

MONEDA = "COP"


def generar_representacion_pdf(db: Session, factura: Factura, firma_digital: str | None) -> bytes:
    empresa = db.get(Empresa, factura.empresa_id)
    cliente = factura.cliente
    resolucion = ResolucionDianService(db).obtener(factura.empresa_id, factura.caja_id)

    catalogos = cargar_catalogos_comunes(db)
    tabla_ref = ReferenceTableService(db)
    formas_pago = tabla_ref.listar("formas_pago")
    metodos_pago = tabla_ref.listar("metodos_pago")

    forma_pago_nombre = nombre_catalogo(formas_pago, factura.forma_pago)
    metodo_pago_nombre = nombre_catalogo(metodos_pago, factura.metodo_pago)
    impuestos = agrupar_impuestos(factura.lineas, catalogos["tributos"])

    qr_base64 = generar_qr_png_base64(factura.qr_code_content or "")

    # De aqui en adelante todo texto que se interpola sale escapado (ver
    # pdf_render.py). El QR ya se genero con el contenido crudo.
    # Antes de escapar: el logo son bytes del modelo real.
    logo_html = render_logo_html(empresa)
    factura, empresa, cliente, resolucion = map(escapado, (factura, empresa, cliente, resolucion))
    firma_digital = escapado(firma_digital)

    resolucion_html = ""
    if resolucion:
        resolucion_html = f"""
        <p>Autorizado DIAN para la Facturacion Electronica mediante la resolucion {resolucion.numero_resolucion}
        entre los rangos de facturacion del {resolucion.rango_minimo} al {resolucion.rango_maximo} usando el
        prefijo {resolucion.prefijo}, con vigencia entre las fechas {resolucion.fecha_inicio} al
        {resolucion.fecha_fin}.</p>
        """

    firma_html = ""
    if firma_digital:
        firma_html = f"""
        <div class="firma">
          <p class="label">Firma Digital:</p>
          <p class="mono">{firma_digital}</p>
        </div>
        """

    fecha_emision = formatear_fecha_hora(factura.fecha_envio) if factura.fecha_envio else str(factura.fecha)
    fecha_validacion_html = (
        f"<p><strong>Fecha de Validacion:</strong> {formatear_fecha_hora(factura.fecha_respuesta)}</p>"
        if factura.fecha_respuesta
        else ""
    )
    fecha_vencimiento_html = (
        f"<p><strong>Fecha de Vencimiento:</strong> {factura.fecha_vencimiento}</p>" if factura.fecha_vencimiento else ""
    )

    notas_html = ""
    if factura.notas:
        notas_html = f"""
        <div class="cufe">
          <p class="label">Notas:</p>
          <p style="white-space: pre-line;">{factura.notas}</p>
        </div>
        """

    html = f"""
    <html>
    <head>
    <meta charset="utf-8" />
    <style>{CSS}</style>
    </head>
    <body>
      <div class="encabezado">
        <div class="encabezado-titulo">
          {logo_html}
          <h1>Factura Electronica de Venta No. {factura.numero_completo}</h1>
        </div>
        <div class="encabezado-datos">
          <p><strong>Forma de Pago:</strong> {forma_pago_nombre or "-"}</p>
          <p><strong>Metodo de Pago:</strong> {metodo_pago_nombre or "-"}</p>
          {fecha_vencimiento_html}
          <p><strong>Moneda:</strong> {MONEDA}</p>
          <p><strong>Fecha de Emision:</strong> {fecha_emision}</p>
          {fecha_validacion_html}
        </div>
      </div>

      <div class="partes">
        {render_emisor_html(empresa, catalogos)}
        {render_adquiriente_html(cliente, catalogos)}
        <img class="qr" src="data:image/png;base64,{qr_base64}" alt="Codigo QR" />
      </div>

      <table>
        <thead>
          <tr>
            <th>Cod</th><th>Descripcion</th><th>Cant.</th><th>Precio Unit.</th>
            <th>Subtotal</th><th>IVA</th><th>Total</th>
          </tr>
        </thead>
        <tbody>
          {render_filas_lineas(factura.lineas)}
        </tbody>
      </table>

      <div class="resumen">
        <div class="son">
          <p class="label">Son</p>
          <p>{monto_en_letras(float(factura.total))}</p>
        </div>
        <div class="detalle">
          <p class="label">Detalle de Venta</p>
          <div class="fila"><span>Subtotal</span><span>{formatear_cop(float(factura.subtotal))}</span></div>
          {"".join(f'<div class="fila"><span>{imp["label"]}</span><span>{formatear_cop(imp["monto"])}</span></div>' for imp in impuestos)}
          <div class="fila-total"><span>Total a Pagar</span><span>{formatear_cop(float(factura.total))} {MONEDA}</span></div>
        </div>
      </div>

      {notas_html}

      <div class="cufe">
        <p class="label">CUFE:</p>
        <p class="mono">{factura.cufe}</p>
      </div>

      {firma_html}

      <div class="pie">
        {resolucion_html}
        <p>{PIE_SOFTWARE_DOCUMENTO}</p>
      </div>
    </body>
    </html>
    """

    return render_pdf(html)
