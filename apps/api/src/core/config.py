from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=_ENV_FILE, env_file_encoding="utf-8", extra="ignore")

    database_url: str
    environment: str = "development"
    alegra_env: str = "sandbox"
    alegra_base_url: str
    alegra_token: str
    jwt_secret: str
    log_level: str = "INFO"
    # apps/admin y apps/user corren en Vite con puerto variable en dev (ej.
    # 5173/5174) -- en production, fijar el(los) origin(es) reales via env var.
    cors_allow_origin_regex: str = r"http://localhost:\d+"

    # Resend (https://resend.com) -- proveedor de correo transaccional.
    resend_api_key: str = ""
    email_from: str = "IngeFact <notificaciones@ingefact.com>"
    # URLs base de apps/user y apps/admin, usadas para armar links de
    # login/reset dentro de los correos (ej. {user_app_url}/reset-password?token=...).
    user_app_url: str = "http://localhost:3001"
    admin_app_url: str = "http://localhost:5173"

    # Webhooks de Alegra (ver core/alegra_webhooks.py). URL publica de este
    # API (ej. https://api.ingefact.com) y secreto que Alegra reenvia en el
    # header X-IngeFact-Webhook-Token. Sin ambos no se registran webhooks al
    # crear empresas; en production sin secreto los webhooks se rechazan.
    api_public_url: str = ""
    alegra_webhook_secret: str = ""

    # Monitoreo de errores (ver core/monitoring.py). DSN de Sentry o GlitchTip;
    # vacio = desactivado. El sample rate de trazas de rendimiento va de 0 a 1.
    sentry_dsn: str = ""
    sentry_traces_sample_rate: float = 0.0

    # Costos fijos del negocio para la ganancia mensual del dashboard admin.
    # El servidor se paga en dolares: la TRM es un valor de referencia que
    # se ajusta por env var (no se consulta en linea).
    costo_servidor_usd: float = 8.0
    trm_usd_cop: float = 3200.0
    comision_paquetes_pct: float = 10.0
    # Mes ("AAAA-MM") en que IngeFact salio a produccion: antes no se pagaba
    # servidor, asi que el historico no estima ese costo en meses anteriores.
    mes_lanzamiento: str = "2026-09"

    # Empresa que factura los paquetes vendidos si el admin no eligio otra en
    # Configuracion: la del titular del negocio.
    empresa_facturadora_nit: str = "1083000777"


@lru_cache
def get_settings() -> Settings:
    return Settings()
