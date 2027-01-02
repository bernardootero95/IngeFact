"""Remision: venta de la caja que no va a la DIAN."""

from pydantic import BaseModel

# Si cambia el texto, cambia la version: se guarda cual acepto cada empresa.
VERSION_AVISO_REMISION = "remision-2027-01"
AVISO_REMISION = (
    "La remisión no es una factura ni la reemplaza, y no se envía a la DIAN. Si tu empresa está obligada a "
    "facturar, debes expedir factura electrónica por cada venta, aunque el cliente no la pida o se haya agotado "
    "tu cupo de documentos. No hacerlo puede traer sanciones. El uso de las remisiones y las obligaciones "
    "tributarias de esas ventas son responsabilidad de tu empresa. Ante la duda, consulta a tu contador."
)


class ConfiguracionPuntoVentaResponse(BaseModel):
    remisiones_activas: bool
    control_credito: bool
    aviso_remision: str
    version_aviso: str


class ConfigurarRemisionesRequest(BaseModel):
    activas: bool
    # La version del aviso que se mostro y se acepto; obligatoria al activar.
    version_aviso: str | None = None


class ConfigurarControlCreditoRequest(BaseModel):
    activo: bool
