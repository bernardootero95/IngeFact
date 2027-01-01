"""Consulta en la DIAN, a traves de Alegra, de la factura que tiene un CUFE."""

import base64
from dataclasses import dataclass

from fastapi import HTTPException, status

from src.core.alegra_client import AlegraApiError, AlegraClient, AlegraTransientError
from src.core.alegra_errors import map_alegra_error
from src.core.factura_ubl_parser import FacturaUblInvalida, ResumenFacturaUbl, parsear_factura_ubl

MENSAJE_ALEGRA_NO_RESPONDE = (
    "El servicio de facturación electrónica no está respondiendo en este momento. Intenta de nuevo en unos minutos."
)


@dataclass(frozen=True)
class FacturaDian:
    # Tal cual la devuelve Alegra.
    respuesta: dict
    xml: bytes
    resumen: ResumenFacturaUbl


def consultar_factura_dian(alegra: AlegraClient, cufe: str, *, no_autorizada: str) -> FacturaDian:
    """`no_autorizada`: que no se puede hacer con ella si la DIAN no la autorizo."""
    try:
        respuesta = alegra.get_document_by_track_id(cufe)
    except AlegraApiError as exc:
        if exc.status_code == 404:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, "La DIAN no tiene registrada ninguna factura con ese CUFE."
            ) from exc
        raise HTTPException(status.HTTP_400_BAD_REQUEST, map_alegra_error(exc.status_code, exc.body)) from exc
    except AlegraTransientError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, MENSAJE_ALEGRA_NO_RESPONDE) from exc

    if respuesta.get("dianStatus") != "AUTHORIZED":
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, f"Esa factura no está autorizada por la DIAN, {no_autorizada}."
        )
    contenido = (respuesta.get("xmlDocument") or {}).get("content")
    if not contenido:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY, "La DIAN no devolvió el XML de la factura. Intenta de nuevo en unos minutos."
        )
    try:
        xml = base64.b64decode(contenido)
        return FacturaDian(respuesta, xml, parsear_factura_ubl(xml))
    except (FacturaUblInvalida, ValueError) as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
