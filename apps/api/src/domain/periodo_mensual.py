"""Mes del cupo de Punto de venta: cuenta desde la fecha de compra. Si se
compra el 15, el cupo se renueva cada 15; si se compra el 31, en los meses
mas cortos se renueva el ultimo dia y vuelve al 31 cuando exista."""

import calendar
from datetime import date


def sumar_meses(ancla: date, meses: int) -> date:
    indice = ancla.year * 12 + ancla.month - 1 + meses
    anio, mes = divmod(indice, 12)
    mes += 1
    return date(anio, mes, min(ancla.day, calendar.monthrange(anio, mes)[1]))


def mes_de(ancla: date, dia: date) -> tuple[date, date]:
    """(primer dia, primer dia del mes siguiente) del mes del plan que
    contiene `dia`. Un dia anterior a la compra cae en el primer mes."""
    n = max((dia.year - ancla.year) * 12 + dia.month - ancla.month, 0)
    if n and sumar_meses(ancla, n) > dia:
        n -= 1
    return sumar_meses(ancla, n), sumar_meses(ancla, n + 1)


def meses_hasta(ancla: date, dia: date) -> list[tuple[date, date]]:
    """Todos los meses del plan desde la compra hasta el que contiene `dia`."""
    ultimo = mes_de(ancla, dia)[0]
    meses = []
    n = 0
    while (inicio := sumar_meses(ancla, n)) <= ultimo:
        meses.append((inicio, sumar_meses(ancla, n + 1)))
        n += 1
    return meses
