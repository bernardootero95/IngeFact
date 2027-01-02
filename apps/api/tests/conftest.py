import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.core.config import get_settings  # noqa: E402
from src.core.rate_limit import limiter  # noqa: E402
from src.infrastructure.db import models  # noqa: E402,F401
from src.infrastructure.db.session import Base, get_db  # noqa: E402
from src.main import app  # noqa: E402

# TEST_DATABASE_NAME permite correr partes de la suite a la vez, cada una en su base.
TEST_DATABASE_URL = (
    get_settings().database_url.rsplit("/", 1)[0] + "/" + os.environ.get("TEST_DATABASE_NAME", "ingefact_test")
)

# Modulos de src/application que importan EmailClient -- se agregan aqui a
# medida que mas servicios envian correo, para que ningun test golpee la red
# real de Resend por construir un EmailClient() default sin querer.
_MODULOS_CON_EMAIL_CLIENT = (
    "src.application.auth_service",
    "src.application.cotizacion_service",
    "src.application.documento_soporte_service",
    "src.application.empresa_admin_service",
    "src.application.empresa_service",
    "src.application.factura_service",
    "src.application.nota_credito_service",
    "src.application.nota_debito_service",
    "src.application.suscripcion_service",
)


class HabilitadaEnDianMixin:
    """Para los fakes de AlegraClient de los flujos de envio: la empresa
    aparece habilitada ante la DIAN (factura y nomina), asi
    HabilitacionDianService.verificar_habilitada no bloquea el envio."""

    def get_company(self, company_id):
        return {"id": company_id, "governmentStatus": {"invoices": "AUTHORIZED", "payrolls": "AUTHORIZED"}}


class FakeEmailClient:
    """Nunca golpea la red -- registra los correos "enviados" para poder
    inspeccionarlos en el test, mismo patron que FakeAlegraClient."""

    def __init__(self, fail: bool = False):
        self.fail = fail
        self.sent = []

    def send(self, to, subject, html, attachments=None):
        from src.core.email_client import EmailSendError

        if self.fail:
            raise EmailSendError("fallo simulado de Resend")
        self.sent.append({"to": to, "subject": subject, "html": html, "attachments": attachments})


@pytest.fixture(autouse=True)
def _no_real_emails(monkeypatch):
    """Parchea la clase EmailClient en cada modulo que la usa, para que toda
    instancia creada sin `email_client` explicito (el default de cada
    servicio) use un fake en memoria en vez de llamar a Resend de verdad."""
    for modulo in _MODULOS_CON_EMAIL_CLIENT:
        monkeypatch.setattr(f"{modulo}.EmailClient", FakeEmailClient)


@pytest.fixture
def fake_email_client():
    return FakeEmailClient()


@pytest.fixture(autouse=True)
def _sin_segundo_plano(monkeypatch):
    """Las facturas de la caja quedan en cola: cada prueba las envia con su
    Alegra de mentira y en su base de datos."""
    monkeypatch.setattr("src.presentation.routes.tenant_caja.enviar_en_segundo_plano", lambda factura_id: None)


@pytest.fixture(autouse=True)
def _no_real_pdf(monkeypatch):
    """generar_representacion_pdf usa WeasyPrint, que necesita librerias de
    sistema (Pango/GObject) ausentes en Windows sin GTK3 instalado -- se
    fakea siempre en tests (deterministico y rapido de paso, la calidad
    real del PDF se verifica aparte, en Docker) en vez de depender de que
    la maquina donde corren los tests tenga esas librerias."""
    monkeypatch.setattr(
        "src.application.factura_service.generar_representacion_pdf",
        lambda db, factura, firma_digital: b"%PDF-fake%",
    )
    monkeypatch.setattr(
        "src.application.cotizacion_service.generar_pdf_cotizacion",
        lambda db, cotizacion: b"%PDF-fake%",
    )
    monkeypatch.setattr(
        "src.application.nota_credito_service.generar_representacion_pdf_nota_credito",
        lambda db, nota, firma_digital: b"%PDF-fake%",
    )
    monkeypatch.setattr(
        "src.application.nota_debito_service.generar_representacion_pdf_nota_debito",
        lambda db, nota, firma_digital: b"%PDF-fake%",
    )
    monkeypatch.setattr(
        "src.application.documento_soporte_service.generar_representacion_pdf_documento_soporte",
        lambda db, documento, firma_digital: b"%PDF-fake%",
    )
    monkeypatch.setattr(
        "src.application.nomina_service.generar_representacion_pdf_nomina",
        lambda db, nomina: b"%PDF-fake%",
    )


_engine = create_engine(TEST_DATABASE_URL)
_TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine)


@pytest.fixture(scope="session", autouse=True)
def _setup_test_database():
    Base.metadata.drop_all(bind=_engine)
    Base.metadata.create_all(bind=_engine)
    yield
    Base.metadata.drop_all(bind=_engine)


@pytest.fixture
def db_session():
    session = _TestSessionLocal()
    try:
        yield session
    finally:
        for table in reversed(Base.metadata.sorted_tables):
            session.execute(table.delete())
        session.commit()
        session.close()


@pytest.fixture
def api_client(db_session):
    """TestClient real -- ejercita el stack HTTP completo (JWT, dependencias
    de auth, CORS), a diferencia de instanciar los *Service directamente."""

    def _override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    limiter.reset()
    try:
        yield TestClient(app)
    finally:
        limiter.reset()
        app.dependency_overrides.pop(get_db, None)


@pytest.fixture(autouse=True)
def _reiniciar_limite_de_reenvios():
    from src.application.correo_documento import limite_de_reenvios

    limite_de_reenvios.reiniciar()
    yield
    limite_de_reenvios.reiniciar()
