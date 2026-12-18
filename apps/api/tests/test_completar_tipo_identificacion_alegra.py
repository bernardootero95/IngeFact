import pytest

from scripts.completar_tipo_identificacion_alegra import completar
from src.core.alegra_client import AlegraTransientError
from src.infrastructure.db.models import Empresa


class FakeAlegraClient:
    def __init__(self, companies):
        self.companies = companies
        self.updates = []

    def get_company(self, company_id):
        company = self.companies[company_id]
        if isinstance(company, Exception):
            raise company
        return company

    def update_company(self, company_id, payload):
        self.updates.append((company_id, payload))
        return payload


def _empresa(id_alegra="a-1", numero="900680588", dv="1", tipo="31") -> Empresa:
    return Empresa(
        razon_social=f"Empresa {id_alegra}",
        id_alegra=id_alegra,
        numero_identificacion=numero,
        digito_verificacion=dv,
        tipo_identificacion=tipo,
    )


def test_completa_solo_las_que_no_tienen_tipo_en_alegra():
    alegra = FakeAlegraClient({"a-1": {"identificationType": None}, "a-2": {"identificationType": "31"}})

    conteo = completar([_empresa("a-1"), _empresa("a-2")], alegra, aplicar=True)

    assert alegra.updates == [("a-1", {"identificationType": "31"})]
    assert (conteo["corregidas"], conteo["completas"]) == (1, 1)


def test_modo_reporte_no_escribe():
    alegra = FakeAlegraClient({"a-1": {}})

    conteo = completar([_empresa()], alegra, aplicar=False)

    assert alegra.updates == []
    assert conteo["pendientes"] == 1


@pytest.mark.parametrize("dv", ["2", "", None])
def test_nit_con_dv_que_no_corresponde_queda_por_revisar(dv):
    alegra = FakeAlegraClient({"a-1": {}})

    conteo = completar([_empresa(dv=dv)], alegra, aplicar=True)

    assert alegra.updates == []
    assert conteo["por_revisar"] == 1


def test_un_fallo_de_alegra_no_detiene_las_demas():
    alegra = FakeAlegraClient({"a-1": AlegraTransientError("timeout"), "a-2": {}})

    conteo = completar([_empresa("a-1"), _empresa("a-2")], alegra, aplicar=True)

    assert alegra.updates == [("a-2", {"identificationType": "31"})]
    assert (conteo["fallidas"], conteo["corregidas"]) == (1, 1)
