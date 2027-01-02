import uuid
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import Subquery, and_, case, func, or_, select
from sqlalchemy.orm import Session

from src.core.tiempo import hoy_colombia
from src.domain.credito import CERO
from src.domain.pago_factura import EstadoPago, estado_de_cuenta
from src.infrastructure.db.models import Abono, AbonoAplicacion, Cliente, CuentaCobrar, Factura, NotaCredito, NotaDebito, Venta

# Rechazada o devuelta a borrador para corregir, la factura de la oficina no se
# debe. Lo de la caja si: la mercancia ya se entrego.
ESTADOS_QUE_DEBEN = ("enviada", "aceptada", "anulada")


@dataclass(frozen=True)
class Cuenta:
    id: uuid.UUID
    cliente_id: uuid.UUID
    cliente_nombre: str
    cliente_identificacion: str
    factura_id: uuid.UUID | None
    venta_id: uuid.UUID | None
    numero: str | None
    fecha: date
    vencimiento: date
    valor: Decimal
    abonado: Decimal
    saldo: Decimal
    estado_factura: str

    def estado(self, hoy: date) -> EstadoPago:
        return estado_de_cuenta(self.estado_factura, self.saldo, self.abonado, self.vencimiento, hoy)


@dataclass(frozen=True)
class Resumen:
    saldo: Decimal = CERO
    vencido: Decimal = CERO
    a_favor: Decimal = CERO
    proximo_vencimiento: date | None = None


class SaldosCredito:
    """Cuanto debe cada cliente. Se calcula de lo facturado, mas las notas
    debito, menos las notas credito y los abonos: no hay un saldo guardado que
    se pueda descuadrar."""

    def __init__(self, db: Session):
        self.db = db

    def _cuentas(self, empresa_id: uuid.UUID) -> Subquery:
        def notas(modelo):
            return (
                select(modelo.factura_id, func.sum(modelo.total).label("total"))
                .where(modelo.empresa_id == empresa_id, modelo.estado == "aceptada", modelo.eliminado.is_(None))
                .group_by(modelo.factura_id)
                .subquery()
            )

        credito, debito = notas(NotaCredito), notas(NotaDebito)
        abonos = (
            select(AbonoAplicacion.cuenta_id, func.sum(AbonoAplicacion.valor).label("total"))
            .join(Abono, Abono.id == AbonoAplicacion.abono_id)
            .where(Abono.empresa_id == empresa_id, Abono.anulado.is_(None))
            .group_by(AbonoAplicacion.cuenta_id)
            .subquery()
        )
        valor = CuentaCobrar.valor + func.coalesce(debito.c.total, 0) - func.coalesce(credito.c.total, 0)
        abonado = func.coalesce(abonos.c.total, 0)
        return (
            select(
                CuentaCobrar.id,
                CuentaCobrar.cliente_id,
                CuentaCobrar.factura_id,
                CuentaCobrar.venta_id,
                func.coalesce(Factura.numero_completo, Venta.numero).label("numero"),
                func.coalesce(Factura.estado, "aceptada").label("estado_factura"),
                CuentaCobrar.fecha,
                CuentaCobrar.vencimiento,
                CuentaCobrar.creado,
                valor.label("valor"),
                abonado.label("abonado"),
                func.greatest(valor - abonado, 0).label("saldo"),
                func.greatest(abonado - valor, 0).label("a_favor"),
            )
            .outerjoin(Factura, Factura.id == CuentaCobrar.factura_id)
            .outerjoin(Venta, Venta.id == CuentaCobrar.venta_id)
            .outerjoin(credito, credito.c.factura_id == CuentaCobrar.factura_id)
            .outerjoin(debito, debito.c.factura_id == CuentaCobrar.factura_id)
            .outerjoin(abonos, abonos.c.cuenta_id == CuentaCobrar.id)
            .where(
                CuentaCobrar.empresa_id == empresa_id,
                or_(
                    CuentaCobrar.venta_id.is_not(None),
                    and_(Factura.estado.in_(ESTADOS_QUE_DEBEN), Factura.eliminado.is_(None)),
                ),
            )
            .subquery()
        )

    def por_cliente(self, empresa_id: uuid.UUID) -> Subquery:
        """cliente_id, saldo, vencido, a_favor y proximo_vencimiento."""
        c = self._cuentas(empresa_id).c
        return (
            select(
                c.cliente_id,
                func.sum(c.saldo).label("saldo"),
                func.sum(case((c.vencimiento < hoy_colombia(), c.saldo), else_=0)).label("vencido"),
                func.sum(c.a_favor).label("a_favor"),
                func.min(case((c.saldo > 0, c.vencimiento))).label("proximo_vencimiento"),
            )
            .group_by(c.cliente_id)
            .subquery()
        )

    def de_cliente(self, empresa_id: uuid.UUID, cliente_id: uuid.UUID) -> Resumen:
        s = self.por_cliente(empresa_id)
        fila = self.db.execute(
            select(s.c.saldo, s.c.vencido, s.c.a_favor, s.c.proximo_vencimiento).where(s.c.cliente_id == cliente_id)
        ).first()
        return Resumen(*fila) if fila else Resumen()

    def cuentas(
        self,
        empresa_id: uuid.UUID,
        cliente_id: uuid.UUID | None = None,
        *,
        factura_id: uuid.UUID | None = None,
        solo_pendientes: bool = False,
    ) -> list[Cuenta]:
        """La que vence primero, primero: en ese orden se pagan."""
        c = self._cuentas(empresa_id).c
        query = (
            select(
                c.id, c.cliente_id, Cliente.nombre, Cliente.numero_identificacion, c.factura_id, c.venta_id,
                c.numero, c.fecha, c.vencimiento, c.valor, c.abonado, c.saldo, c.estado_factura,
            )
            .join(Cliente, Cliente.id == c.cliente_id)
            .order_by(c.vencimiento, c.creado, c.id)
        )
        if cliente_id:
            query = query.where(c.cliente_id == cliente_id)
        if factura_id:
            query = query.where(c.factura_id == factura_id)
        if solo_pendientes:
            query = query.where(c.saldo > 0)
        return [Cuenta(*fila) for fila in self.db.execute(query)]
