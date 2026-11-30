import pytest
from fastapi import HTTPException

from src.application.pasos_omitidos_service import PasosOmitidosService, ordenar_omitidos
from src.application.tenant_dashboard_service import TenantDashboardService
from src.core.dependencies import CurrentTenant
from src.infrastructure.db.models import Empresa
from src.presentation.routes.tenant_dashboard import omitir_paso, restaurar_paso
from tests.test_tenant_dashboard_service import HOY, _crear_empresa


def _tenant_de(empresa: Empresa) -> CurrentTenant:
    return CurrentTenant(id=empresa.id, email="tenant@example.com", empresa_id=empresa.id)


def test_empresa_nueva_no_tiene_pasos_omitidos(db_session):
    empresa = _crear_empresa(db_session)

    assert TenantDashboardService(db_session).obtener(empresa.id, HOY).pasos_omitidos == []


def test_omitir_los_pasos_de_facturacion_queda_solo_la_habilitacion(db_session):
    empresa = _crear_empresa(db_session)
    servicio = PasosOmitidosService(db_session)

    for paso in ("factura", "producto", "cliente", "resolucion"):
        servicio.omitir(empresa.id, paso)

    kpis = TenantDashboardService(db_session).obtener(empresa.id, HOY)
    assert kpis.pasos_omitidos == ["resolucion", "cliente", "producto", "factura"]


def test_omitir_es_idempotente(db_session):
    empresa = _crear_empresa(db_session)
    servicio = PasosOmitidosService(db_session)

    servicio.omitir(empresa.id, "cliente")

    assert servicio.omitir(empresa.id, "cliente") == ["cliente"]


def test_restaurar_deshace_la_omision_y_persiste(db_session):
    empresa = _crear_empresa(db_session)
    servicio = PasosOmitidosService(db_session)
    servicio.omitir(empresa.id, "resolucion")
    servicio.omitir(empresa.id, "producto")

    servicio.restaurar(empresa.id, "resolucion")

    db_session.expire_all()
    assert db_session.get(Empresa, empresa.id).pasos_omitidos == ["producto"]


def test_restaurar_un_paso_no_omitido_no_falla(db_session):
    empresa = _crear_empresa(db_session)

    assert PasosOmitidosService(db_session).restaurar(empresa.id, "factura") == []


@pytest.mark.parametrize("paso", ["alegra", "inventado", ""])
def test_la_habilitacion_y_pasos_desconocidos_no_se_pueden_omitir(db_session, paso):
    empresa = _crear_empresa(db_session)

    with pytest.raises(HTTPException) as exc:
        PasosOmitidosService(db_session).omitir(empresa.id, paso)

    assert exc.value.status_code == 422
    assert "habilitación ante la DIAN" in exc.value.detail
    db_session.expire_all()
    assert db_session.get(Empresa, empresa.id).pasos_omitidos == []


def test_omitir_en_una_empresa_no_afecta_a_otra(db_session):
    empresa_a = _crear_empresa(db_session, nit="900618467")
    empresa_b = _crear_empresa(db_session, nit="900618468")

    PasosOmitidosService(db_session).omitir(empresa_a.id, "cliente")

    assert TenantDashboardService(db_session).obtener(empresa_b.id, HOY).pasos_omitidos == []


def test_rutas_omitir_y_restaurar_usan_la_empresa_del_tenant(db_session):
    empresa = _crear_empresa(db_session)
    tenant = _tenant_de(empresa)

    omitida = omitir_paso("resolucion", db=db_session, tenant=tenant)
    restaurada = restaurar_paso("resolucion", db=db_session, tenant=tenant)

    assert omitida.pasos_omitidos == ["resolucion"]
    assert restaurada.pasos_omitidos == []


def test_ordenar_omitidos_descarta_desconocidos_y_repetidos():
    assert ordenar_omitidos(["factura", "alegra", "cliente", "factura"]) == ["cliente", "factura"]
    assert ordenar_omitidos(None) == []
