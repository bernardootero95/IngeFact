"""Cuentas de una venta de la caja. El precio ya trae el IVA y el total de
cada linea va en pesos cerrados, que es lo que se cobra: el impuesto se separa
de ese total, asi lo impreso, lo cobrado y lo facturado siempre coinciden."""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

CENTAVO = Decimal("0.01")
PESO = Decimal("1")
CERO = Decimal("0")


@dataclass(frozen=True)
class LineaPorCobrar:
    cantidad: Decimal
    # Por unidad, con IVA.
    precio: Decimal
    tarifa: Decimal = CERO
    descuento: Decimal = CERO
    # Impuesto monofasico por unidad, que no paga IVA (ver calculo_linea).
    excluido_unitario: Decimal = CERO


@dataclass(frozen=True)
class LineaCobrada:
    descuento: Decimal
    subtotal: Decimal
    excluido: Decimal
    impuesto: Decimal
    total: Decimal


def redondear(valor: Decimal, unidad: Decimal) -> Decimal:
    return valor.quantize(unidad, rounding=ROUND_HALF_UP)


def _repartir(descuento: Decimal, valores: list[Decimal]) -> list[Decimal]:
    """El descuento de toda la venta, en proporcion a cada linea y sin que
    sobre ni falte un peso."""
    total = sum(valores, CERO)
    partes, acumulado, repartido = [], CERO, CERO
    for valor in valores:
        acumulado += valor
        hasta_aqui = redondear(descuento * acumulado / total, PESO)
        partes.append(hasta_aqui - repartido)
        repartido = hasta_aqui
    return partes


def _cobrar(linea: LineaPorCobrar, total: Decimal, descuento: Decimal) -> LineaCobrada:
    excluido = redondear(linea.cantidad * linea.excluido_unitario, CENTAVO)
    if excluido > total:
        raise ValueError("El precio no alcanza a cubrir el impuesto que ya trae el producto.")
    base = redondear((total - excluido) / (1 + linea.tarifa / 100), CENTAVO)
    subtotal = base + excluido
    return LineaCobrada(
        descuento=descuento,
        subtotal=subtotal,
        excluido=excluido,
        impuesto=total - subtotal,
        total=total,
    )


def cobrar_lineas(lineas: list[LineaPorCobrar], descuento_general: Decimal = CERO) -> list[LineaCobrada]:
    descuentos = [redondear(li.descuento, PESO) for li in lineas]
    netos = [redondear(li.cantidad * li.precio, PESO) - d for li, d in zip(lineas, descuentos)]
    if any(neto <= 0 for neto in netos):
        raise ValueError("Cada producto debe quedar con un valor mayor a 0.")
    descuento_general = redondear(descuento_general, PESO)
    if descuento_general >= sum(netos, CERO):
        raise ValueError("El descuento debe ser menor que el total de la venta.")
    partes = _repartir(descuento_general, netos)
    totales = [neto - parte for neto, parte in zip(netos, partes)]
    if any(total <= 0 for total in totales):
        raise ValueError("El descuento deja un producto en cero. Baja el descuento o quita ese producto.")
    return [_cobrar(li, t, d + p) for li, t, d, p in zip(lineas, totales, descuentos, partes)]
