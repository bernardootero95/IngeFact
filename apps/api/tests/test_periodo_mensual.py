from datetime import date

import pytest

from src.domain.cantidad import cantidad_valida, formatear_cantidad
from src.domain.periodo_mensual import mes_de, meses_hasta, sumar_meses


@pytest.mark.parametrize(
    ("dia", "esperado"),
    [
        (date(2027, 1, 15), (date(2027, 1, 15), date(2027, 2, 15))),
        (date(2027, 2, 14), (date(2027, 1, 15), date(2027, 2, 15))),
        (date(2027, 2, 15), (date(2027, 2, 15), date(2027, 3, 15))),
        (date(2027, 1, 1), (date(2027, 1, 15), date(2027, 2, 15))),  # antes de la compra
        (date(2028, 1, 14), (date(2027, 12, 15), date(2028, 1, 15))),
    ],
)
def test_el_mes_cuenta_desde_el_dia_de_compra(dia, esperado):
    assert mes_de(date(2027, 1, 15), dia) == esperado


def test_compra_el_31_se_ajusta_en_los_meses_cortos_y_vuelve_al_31():
    ancla = date(2027, 1, 31)
    assert [sumar_meses(ancla, n) for n in range(4)] == [
        date(2027, 1, 31), date(2027, 2, 28), date(2027, 3, 31), date(2027, 4, 30)
    ]
    assert mes_de(ancla, date(2027, 2, 27)) == (date(2027, 1, 31), date(2027, 2, 28))
    assert mes_de(ancla, date(2027, 3, 30)) == (date(2027, 2, 28), date(2027, 3, 31))


def test_meses_hasta_incluye_el_actual():
    assert len(meses_hasta(date(2027, 1, 15), date(2027, 3, 20))) == 3


def test_cantidad_admite_tres_decimales():
    assert cantidad_valida(0.1254) == 0.125
    with pytest.raises(ValueError):
        cantidad_valida(0.0001)


@pytest.mark.parametrize(
    ("valor", "texto"), [(2, "2"), ("2.000", "2"), (0.125, "0,125"), (1.5, "1,5"), (1200, "1.200"), (10, "10")]
)
def test_cantidad_se_escribe_sin_ceros_de_relleno(valor, texto):
    assert formatear_cantidad(valor) == texto
