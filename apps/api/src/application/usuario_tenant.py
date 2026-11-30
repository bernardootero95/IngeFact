"""Alta del usuario de acceso de una empresa (tenant) con clave temporal.

Lo comparten el alta de empresa (empresa_service) y la edicion de una empresa
que llego sin usuario desde el sync con Alegra (empresa_admin_service)."""

import logging
import uuid

from src.core.config import get_settings
from src.core.email_client import EmailClient, EmailSendError
from src.core.email_templates import plantilla_invitacion_tenant
from src.core.security import generate_temp_password, hash_password
from src.infrastructure.db.models import UsuarioEmpresa

logger = logging.getLogger(__name__)


def nuevo_usuario_tenant(empresa_id: uuid.UUID, nombre: str, email: str) -> tuple[UsuarioEmpresa, str]:
    """Arma (sin persistir) el usuario con una clave temporal que debe cambiar
    en su primer inicio de sesion. Devuelve tambien la clave en claro para
    mandarla en la invitacion -- no se guarda en ningun otro lado."""
    password_temporal = generate_temp_password()
    usuario = UsuarioEmpresa(
        empresa_id=empresa_id,
        nombre=nombre,
        email=email,
        password_hash=hash_password(password_temporal),
        debe_cambiar_password=True,
    )
    return usuario, password_temporal


def enviar_invitacion_tenant(email_client: EmailClient, nombre: str, email: str, password_temporal: str) -> None:
    """Best-effort: un fallo de envio no deshace el usuario ya creado, solo se
    registra (el staff puede reenviar el acceso con "olvide mi contrasena")."""
    login_url = f"{get_settings().user_app_url}/login"
    subject, html = plantilla_invitacion_tenant(nombre, email, password_temporal, login_url)
    try:
        email_client.send(to=email, subject=subject, html=html)
    except EmailSendError as exc:
        logger.error("No se pudo enviar el correo de invitacion a %s: %s", email, exc)
