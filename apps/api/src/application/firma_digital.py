"""Firma digital (ds:SignatureValue) de un documento electronico ya emitido,
compartida por Factura, Nota Credito, Nota Debito y Documento Soporte."""

import xml.etree.ElementTree as ET
from typing import Callable

import httpx
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from src.core.xml_utils import extraer_firma_digital


def obtener_firma_cacheada(
    db: Session,
    documento,
    descargar_xml: Callable[[], bytes],
    xml_bytes: bytes | None = None,
) -> str:
    """La firma es inmutable una vez emitido el documento: se cachea en
    `documento.firma_digital` la primera vez que se pide. Si el llamador ya
    descargo el XML (correo: lo adjunta) lo pasa en `xml_bytes` y no se baja
    otra vez -- antes cada correo descargaba el mismo XML dos veces, y la
    segunda descarga colgada dejaba al cliente sin correo (Sentry
    INGEFACT-API-2, 2026-12-07)."""
    if documento.firma_digital:
        return documento.firma_digital

    try:
        firma = extraer_firma_digital(xml_bytes if xml_bytes is not None else descargar_xml())
    except (httpx.HTTPError, ET.ParseError) as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "No se pudo obtener la firma digital del XML.") from exc

    if not firma:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "El XML no contiene una firma digital.")

    documento.firma_digital = firma
    db.add(documento)
    db.commit()
    return firma
