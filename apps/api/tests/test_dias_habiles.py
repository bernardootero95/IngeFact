from datetime import date

import pytest

from src.core.dias_habiles import festivos_colombia, sumar_dias_habiles


def test_festivos_colombia_2026():
    assert sorted(festivos_colombia(2026)) == [
        date(2026, 1, 1), date(2026, 1, 12), date(2026, 3, 23), date(2026, 4, 2), date(2026, 4, 3),
        date(2026, 5, 1), date(2026, 5, 18), date(2026, 6, 8), date(2026, 6, 15), date(2026, 6, 29),
        date(2026, 7, 20), date(2026, 8, 7), date(2026, 8, 17), date(2026, 10, 12), date(2026, 11, 2),
        date(2026, 11, 16), date(2026, 12, 8), date(2026, 12, 25),
    ]  # fmt: skip


@pytest.mark.parametrize(
    ("desde", "vence"),
    [
        (date(2026, 9, 28), date(2026, 10, 1)),  # lunes: sin fin de semana de por medio
        (date(2026, 9, 25), date(2026, 9, 30)),  # viernes: salta sabado y domingo
        (date(2026, 9, 26), date(2026, 9, 30)),  # sabado: cuenta desde el lunes
        (date(2026, 4, 1), date(2026, 4, 8)),  # Semana Santa
        (date(2026, 12, 30), date(2027, 1, 5)),  # cambio de anio
    ],
)
def test_sumar_dias_habiles(desde, vence):
    assert sumar_dias_habiles(desde, 3) == vence
