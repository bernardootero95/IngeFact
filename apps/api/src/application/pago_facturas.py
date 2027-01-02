import uuid

from sqlalchemy.orm import Session

from src.application.credito_facturas import controla_credito
from src.application.saldos_credito import SaldosCredito
from src.core.tiempo import hoy_colombia
from src.domain.pago_factura import PagoFactura, estado_sin_cuenta
from src.infrastructure.db.models import Factura


class PagoFacturas:
    """El estado de pago de las facturas, para quien controla el credito."""

    def __init__(self, db: Session):
        self.db = db

    def de(self, empresa_id: uuid.UUID, facturas: list[Factura]) -> dict[uuid.UUID, PagoFactura]:
        """Por factura; las que no tienen estado de pago no vienen."""
        if not facturas or not controla_credito(self.db, empresa_id):
            return {}
        una = facturas[0].id if len(facturas) == 1 else None
        hoy = hoy_colombia()
        cuentas = {c.factura_id: c for c in SaldosCredito(self.db).cuentas(empresa_id, factura_id=una)}
        pagos = {}
        for factura in facturas:
            cuenta = cuentas.get(factura.id)
            if cuenta is not None:
                pagos[factura.id] = PagoFactura(
                    estado=cuenta.estado(hoy), valor=cuenta.valor, abonado=cuenta.abonado, saldo=cuenta.saldo,
                    vencimiento=cuenta.vencimiento,
                )
            elif estado := estado_sin_cuenta(factura.estado, factura.forma_pago):
                pagos[factura.id] = PagoFactura(estado=estado)
        return pagos
