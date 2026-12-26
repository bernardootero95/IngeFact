from datetime import date, timedelta
from functools import lru_cache

# (mes, dia). Ley 51 de 1983 ("Ley Emiliani").
_FESTIVOS_FIJOS = ((1, 1), (5, 1), (7, 20), (8, 7), (12, 8), (12, 25))
_FESTIVOS_AL_LUNES = ((1, 6), (3, 19), (6, 29), (8, 15), (10, 12), (11, 1), (11, 11))
# Dias desde el domingo de Pascua: jueves y viernes santo, Ascension, Corpus
# Christi y Sagrado Corazon (los tres ultimos ya trasladados al lunes).
_FESTIVOS_DESDE_PASCUA = (-3, -2, 43, 64, 71)


def _domingo_de_pascua(anio: int) -> date:
    """Algoritmo gregoriano anonimo (Meeus/Jones/Butcher)."""
    a = anio % 19
    b, c = divmod(anio, 100)
    d, e = divmod(b, 4)
    g = (8 * b + 13) // 25
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    m = (32 + 2 * e + 2 * i - h - k) % 7
    n = (a + 11 * h + 22 * m) // 451
    mes, dia = divmod(h + m - 7 * n + 114, 31)
    return date(anio, mes, dia + 1)


@lru_cache
def festivos_colombia(anio: int) -> frozenset[date]:
    pascua = _domingo_de_pascua(anio)
    trasladados = (date(anio, mes, dia) for mes, dia in _FESTIVOS_AL_LUNES)
    return frozenset(
        [date(anio, mes, dia) for mes, dia in _FESTIVOS_FIJOS]
        + [f + timedelta(days=-f.weekday() % 7) for f in trasladados]
        + [pascua + timedelta(days=d) for d in _FESTIVOS_DESDE_PASCUA]
    )


def es_dia_habil(dia: date) -> bool:
    return dia.weekday() < 5 and dia not in festivos_colombia(dia.year)


def sumar_dias_habiles(desde: date, cantidad: int) -> date:
    """El dia inicial no cuenta: el plazo corre desde el dia siguiente."""
    dia = desde
    while cantidad > 0:
        dia += timedelta(days=1)
        if es_dia_habil(dia):
            cantidad -= 1
    return dia
