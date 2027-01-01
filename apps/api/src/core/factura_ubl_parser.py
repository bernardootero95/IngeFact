"""Lectura del XML UBL (DIAN) de una factura electronica de venta.

Se usa en Facturas Recibidas: Alegra (GET /get-by-trackid) devuelve el XML
que reposa en la DIAN para un CUFE, y de ahi sale el resumen que ve el
tenant (numero, proveedor, fechas, forma de pago, total). Funcion pura, sin
BD ni red, para poder probarla con XML fijos.
"""

import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation

NS = {
    "cac": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
    "cbc": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
    "sts": "dian:gov:co:facturaelectronica:Structures-2-1",
}

# Tabla DIAN de formas de pago (PaymentMeans/ID).
FORMA_PAGO_CONTADO = "1"
FORMA_PAGO_CREDITO = "2"
FORMA_PAGO_LABELS = {FORMA_PAGO_CONTADO: "Contado", FORMA_PAGO_CREDITO: "Crédito"}


class FacturaUblInvalida(ValueError):
    """El XML no es una factura electronica de venta legible."""


@dataclass(frozen=True)
class ResumenFacturaUbl:
    numero: str
    prefijo: str | None
    fecha: date
    fecha_vencimiento: date | None
    forma_pago: str | None
    proveedor_nombre: str
    proveedor_nit: str
    adquiriente_nit: str | None
    total: float


@dataclass(frozen=True)
class LineaFacturaUbl:
    descripcion: str
    codigo: str | None
    codigo_barras: str | None
    cantidad: Decimal
    # Sin impuestos y ya con los descuentos de la linea.
    subtotal: Decimal
    tarifa_iva: Decimal
    iva: Decimal
    otros_impuestos: Decimal


@dataclass(frozen=True)
class DetalleFacturaUbl:
    moneda: str
    # De toda la factura, no de una linea.
    descuento: Decimal
    cargos: Decimal
    lineas: list[LineaFacturaUbl]


# Codigos DIAN: 01 es IVA; 010 es el estandar GTIN (codigo de barras).
TRIBUTO_IVA = "01"
ESTANDAR_GTIN = "010"


def _texto(nodo: ET.Element | None, ruta: str) -> str | None:
    if nodo is None:
        return None
    encontrado = nodo.find(ruta, NS)
    if encontrado is None or encontrado.text is None:
        return None
    return encontrado.text.strip() or None


def _fecha(valor: str | None) -> date | None:
    if not valor:
        return None
    try:
        return date.fromisoformat(valor[:10])
    except ValueError:
        return None


def _extraer_invoice(raiz: ET.Element) -> ET.Element:
    """La DIAN puede devolver la factura directa (<Invoice>) o envuelta en un
    <AttachedDocument> con el XML de la factura como texto dentro de
    cac:Attachment/cac:ExternalReference/cbc:Description."""
    nombre = raiz.tag.rsplit("}", 1)[-1]
    if nombre == "Invoice":
        return raiz
    if nombre == "AttachedDocument":
        embebido = _texto(raiz, "cac:Attachment/cac:ExternalReference/cbc:Description")
        if embebido:
            return _extraer_invoice(ET.fromstring(embebido))
    raise FacturaUblInvalida("El documento consultado no es una factura electrónica de venta.")


def _parte(invoice: ET.Element, grupo: str) -> ET.Element | None:
    return invoice.find(f"cac:{grupo}/cac:Party", NS)


def _leer_invoice(xml: bytes | str) -> ET.Element:
    try:
        return _extraer_invoice(ET.fromstring(xml))
    except ET.ParseError as exc:
        raise FacturaUblInvalida("No se pudo leer el XML de la factura.") from exc


def parsear_factura_ubl(xml: bytes | str) -> ResumenFacturaUbl:
    invoice = _leer_invoice(xml)

    numero = _texto(invoice, "cbc:ID")
    fecha = _fecha(_texto(invoice, "cbc:IssueDate"))
    proveedor = _parte(invoice, "AccountingSupplierParty")
    adquiriente = _parte(invoice, "AccountingCustomerParty")
    proveedor_nombre = _texto(proveedor, "cac:PartyTaxScheme/cbc:RegistrationName") or _texto(
        proveedor, "cac:PartyLegalEntity/cbc:RegistrationName"
    )
    proveedor_nit = _texto(proveedor, "cac:PartyTaxScheme/cbc:CompanyID")
    total = _texto(invoice, "cac:LegalMonetaryTotal/cbc:PayableAmount")

    if not (numero and fecha and proveedor_nombre and proveedor_nit and total):
        raise FacturaUblInvalida("El XML de la factura no trae los datos mínimos (número, fecha, proveedor, total).")

    pago = invoice.find("cac:PaymentMeans", NS)
    return ResumenFacturaUbl(
        numero=numero,
        prefijo=_texto(invoice, ".//sts:Prefix"),
        fecha=fecha,
        fecha_vencimiento=_fecha(_texto(pago, "cbc:PaymentDueDate") or _texto(invoice, "cbc:DueDate")),
        forma_pago=_texto(pago, "cbc:ID"),
        proveedor_nombre=proveedor_nombre,
        proveedor_nit=proveedor_nit,
        adquiriente_nit=_texto(adquiriente, "cac:PartyTaxScheme/cbc:CompanyID"),
        total=float(total),
    )


def _decimal(valor: str | None) -> Decimal:
    try:
        numero = Decimal(valor or "0")
    except InvalidOperation as exc:
        raise FacturaUblInvalida("El XML de la factura trae un valor que no se puede leer.") from exc
    if not numero.is_finite() or numero < 0:
        raise FacturaUblInvalida("El XML de la factura trae un valor que no se puede leer.")
    return numero


def _impuestos(linea: ET.Element) -> tuple[Decimal, Decimal, Decimal]:
    """(tarifa de IVA, IVA, los demas impuestos) de una linea."""
    tarifa = iva = otros = Decimal(0)
    for subtotal in linea.findall("cac:TaxTotal/cac:TaxSubtotal", NS):
        valor = _decimal(_texto(subtotal, "cbc:TaxAmount"))
        if _texto(subtotal, "cac:TaxCategory/cac:TaxScheme/cbc:ID") == TRIBUTO_IVA:
            iva += valor
            tarifa = max(tarifa, _decimal(_texto(subtotal, "cac:TaxCategory/cbc:Percent")))
        else:
            otros += valor
    return tarifa, iva, otros


def _linea(nodo: ET.Element) -> LineaFacturaUbl:
    estandar = nodo.find("cac:Item/cac:StandardItemIdentification/cbc:ID", NS)
    es_gtin = estandar is not None and estandar.get("schemeID") == ESTANDAR_GTIN
    tarifa, iva, otros = _impuestos(nodo)
    return LineaFacturaUbl(
        descripcion=_texto(nodo, "cac:Item/cbc:Description") or "Sin descripción",
        codigo=_texto(nodo, "cac:Item/cac:SellersItemIdentification/cbc:ID"),
        codigo_barras=(estandar.text or "").strip() or None if es_gtin else None,
        cantidad=_decimal(_texto(nodo, "cbc:InvoicedQuantity")),
        subtotal=_decimal(_texto(nodo, "cbc:LineExtensionAmount")),
        tarifa_iva=tarifa,
        iva=iva,
        otros_impuestos=otros,
    )


def parsear_detalle_ubl(xml: bytes | str) -> DetalleFacturaUbl:
    """Las lineas de la factura, para registrarla como compra."""
    invoice = _leer_invoice(xml)
    descuento = cargos = Decimal(0)
    for ajuste in invoice.findall("cac:AllowanceCharge", NS):
        valor = _decimal(_texto(ajuste, "cbc:Amount"))
        if _texto(ajuste, "cbc:ChargeIndicator") == "true":
            cargos += valor
        else:
            descuento += valor
    lineas = [_linea(nodo) for nodo in invoice.findall("cac:InvoiceLine", NS)]
    return DetalleFacturaUbl(
        moneda=_texto(invoice, "cbc:DocumentCurrencyCode") or "COP",
        descuento=descuento,
        cargos=cargos,
        lineas=[linea for linea in lineas if linea.cantidad > 0],
    )
