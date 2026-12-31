"""Cupo de Punto de venta: mensual (cuenta desde la fecha de compra), y las
bolsas de documentos que se gastan cuando el del mes se agota.

Lo gastado de las bolsas se calcula contando documentos, como el cupo: es la
suma de lo que cada mes paso de su cupo. Solo cuando el plan cambia se guarda
en BolsaEmpresa.consumida lo gastado hasta ahi (liquidar_bolsas), porque
despues ya no se podria saber con que cupo se midio cada mes."""

from datetime import date, datetime, time, timedelta

from sqlalchemy import DateTime, func, literal, select
from sqlalchemy.dialects.postgresql import ARRAY, array
from sqlalchemy.orm import Session

from src.core.tiempo import ZONA_HORARIA_COLOMBIA, hoy_colombia
from src.domain.periodo_mensual import mes_de, meses_hasta
from src.infrastructure.db.models import BolsaEmpresa, Factura, NotaCredito, NotaDebito, Suscripcion

INSTANTE = timedelta(microseconds=1)


def medianoche(dia: date) -> datetime:
    return datetime.combine(dia, time.min, tzinfo=ZONA_HORARIA_COLOMBIA)


def _dia_vigente(suscripcion: Suscripcion) -> date:
    """Hoy, o el ultimo dia del plan si ya vencio."""
    return min(hoy_colombia(), suscripcion.fecha_fin)


def mes_actual(suscripcion: Suscripcion) -> tuple[date, date]:
    """(primer dia, dia en que se renueva el cupo)."""
    return mes_de(suscripcion.fecha_inicio, _dia_vigente(suscripcion))


def ventana_del_mes(suscripcion: Suscripcion) -> tuple[datetime, datetime]:
    """Instantes entre los que se cuenta el cupo del mes actual."""
    inicio, siguiente = mes_actual(suscripcion)
    desde = medianoche(inicio)
    if suscripcion.inicio_conteo is not None:
        desde = max(desde, suscripcion.inicio_conteo)
    fin_plan = medianoche(suscripcion.fecha_fin + timedelta(days=1))
    return desde, min(medianoche(siguiente), fin_plan) - INSTANTE


def _bolsas(db: Session, empresa_id) -> list[BolsaEmpresa]:
    return list(
        db.execute(select(BolsaEmpresa).where(BolsaEmpresa.empresa_id == empresa_id).order_by(BolsaEmpresa.creado))
        .scalars()
    )


def _saldo_guardado(bolsas: list[BolsaEmpresa]) -> int:
    return sum(b.cantidad - b.consumida for b in bolsas)


def _excesos_por_mes(db: Session, suscripcion: Suscripcion) -> list[int]:
    """Cuantos documentos paso cada mes de su cupo, del primero al actual,
    contando solo lo posterior a la ultima liquidacion."""
    desde = max(
        (d for d in (medianoche(suscripcion.fecha_inicio), suscripcion.inicio_conteo, suscripcion.bolsas_desde) if d)
    )
    meses = meses_hasta(suscripcion.fecha_inicio, _dia_vigente(suscripcion))
    limites = array(
        [literal(medianoche(inicio), DateTime(timezone=True)) for inicio, _ in meses],
        type_=DateTime(timezone=True),
    ).cast(ARRAY(DateTime(timezone=True)))
    _, hasta = ventana_del_mes(suscripcion)

    usados = [0] * len(meses)
    for modelo, estados, origen in (
        (Factura, ("aceptada", "anulada"), Factura.caja_id.is_not(None)),
        (NotaCredito, ("aceptada",), NotaCredito.factura.has(Factura.caja_id.is_not(None))),
        (NotaDebito, ("aceptada",), NotaDebito.factura.has(Factura.caja_id.is_not(None))),
    ):
        mes = func.width_bucket(modelo.fecha_envio, limites)
        filas = db.execute(
            select(mes, func.count())
            .where(
                modelo.empresa_id == suscripcion.empresa_id,
                modelo.estado.in_(estados),
                origen,
                modelo.fecha_envio >= desde,
                modelo.fecha_envio <= hasta,
            )
            .group_by(mes)
        ).all()
        for numero, cantidad in filas:
            usados[numero - 1] += cantidad
    return [max(cantidad - suscripcion.max_documentos, 0) for cantidad in usados]


def saldo_bolsas(db: Session, suscripcion: Suscripcion) -> int:
    """Documentos de bolsas que le quedan a la empresa."""
    guardado = _saldo_guardado(_bolsas(db, suscripcion.empresa_id))
    if guardado == 0:
        return 0
    return max(guardado - sum(_excesos_por_mes(db, suscripcion)), 0)


def liquidar_bolsas(db: Session, suscripcion: Suscripcion, *, incluir_mes_actual: bool) -> None:
    """Guarda lo gastado de las bolsas antes de cambiar el plan (no hace
    commit). Al renovar se liquida todo, porque el conteo arranca de cero; al
    ampliar o corregir, solo los meses cerrados: el actual se vuelve a medir
    con el cupo nuevo. Las bolsas mas viejas se gastan primero."""
    bolsas = _bolsas(db, suscripcion.empresa_id)
    if _saldo_guardado(bolsas):
        excesos = _excesos_por_mes(db, suscripcion)
        pendiente = sum(excesos if incluir_mes_actual else excesos[:-1])
        for bolsa in bolsas:
            gastado = min(bolsa.cantidad - bolsa.consumida, pendiente)
            bolsa.consumida += gastado
            pendiente -= gastado
    corte = ventana_del_mes(suscripcion)[0]
    if not incluir_mes_actual:
        suscripcion.bolsas_desde = max(corte, suscripcion.bolsas_desde or corte)
