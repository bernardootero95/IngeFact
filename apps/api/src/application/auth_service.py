import logging
import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from src.core.config import get_settings
from src.core.dependencies import MENSAJE_EMPRESA_SUSPENDIDA, empresa_suspendida
from src.core.email_client import EmailClient, EmailSendError
from src.core.email_templates import plantilla_reset_password
from src.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    refresh_token_expiry,
    reset_token_expiry,
    verify_password,
)
from src.domain.auth import TokenResponse
from src.infrastructure.db.models import PasswordResetToken, RefreshToken, UsuarioAdmin, UsuarioEmpresa

logger = logging.getLogger(__name__)

INVALID_CREDENTIALS = "Correo o contrasena incorrectos."
# Un token rotado hace menos de esto y vuelto a presentar es el mismo
# navegador canjeando en paralelo, no un robo (ver _detectar_reuso).
GRACIA_CANJE_PARALELO_SEGUNDOS = 30


class AuthService:
    def __init__(self, db: Session, environment: str | None = None, email_client: EmailClient | None = None):
        self.db = db
        self.environment = environment if environment is not None else get_settings().environment
        self.email_client = email_client if email_client is not None else EmailClient()

    def _issue_tokens(self, *, user_id: uuid.UUID, user_type: str, rol: str, empresa_id: uuid.UUID | None) -> TokenResponse:
        access = create_access_token(
            user_id=str(user_id),
            user_type=user_type,
            rol=rol,
            empresa_id=str(empresa_id) if empresa_id else None,
        )
        refresh_plain = generate_opaque_token()
        self.db.add(
            RefreshToken(
                user_id=user_id,
                user_type=user_type,
                token_hash=hash_opaque_token(refresh_plain),
                expires_at=refresh_token_expiry(),
            )
        )
        self.db.commit()
        return TokenResponse(access_token=access, refresh_token=refresh_plain)

    def login_admin(self, email: str, password: str) -> TokenResponse:
        user = self.db.query(UsuarioAdmin).filter(UsuarioAdmin.email == email).one_or_none()
        if user is None or user.estado != "activo" or not verify_password(password, user.password_hash):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, INVALID_CREDENTIALS)
        return self._issue_tokens(user_id=user.id, user_type="admin", rol=user.rol, empresa_id=None)

    def login_tenant(self, email: str, password: str) -> TokenResponse:
        user = self.db.query(UsuarioEmpresa).filter(UsuarioEmpresa.email == email).one_or_none()
        if user is None or user.estado != "activo" or not verify_password(password, user.password_hash):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, INVALID_CREDENTIALS)
        # Se revisa despues de la contrasena: el aviso de suspension solo lo ve
        # quien ya probo ser el dueno de la cuenta.
        if empresa_suspendida(self.db, user.empresa_id):
            raise HTTPException(status.HTTP_403_FORBIDDEN, MENSAJE_EMPRESA_SUSPENDIDA)
        tokens = self._issue_tokens(user_id=user.id, user_type="tenant", rol="tenant", empresa_id=user.empresa_id)
        tokens.debe_cambiar_password = user.debe_cambiar_password
        return tokens

    def refresh(self, refresh_token: str) -> TokenResponse:
        token_hash = hash_opaque_token(refresh_token)
        record = self.db.query(RefreshToken).filter(RefreshToken.token_hash == token_hash).one_or_none()

        if record is not None and record.revoked_at is not None:
            self._detectar_reuso(record)

        if record is None or record.expires_at.timestamp() < _now_ts():
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token invalido o expirado.")

        # El lock sobre la fila del usuario serializa este canje con otros
        # canjes y con reset/cambio de contrasena (que toman el mismo lock
        # antes de borrar los tokens). Sin el, dos canjes simultaneos del
        # mismo token generaban dos sesiones, y un canje que se cruzaba con
        # un reset dejaba vivo el token nuevo (auditoria de seguridad run-2).
        model = UsuarioAdmin if record.user_type == "admin" else UsuarioEmpresa
        user = self.db.get(model, record.user_id, with_for_update=True, populate_existing=True)

        # Canje atomico: solo uno puede revocar el token. Si no quedo fila es
        # porque otro lo canjeo o un reset lo borro mientras se esperaba el
        # lock: se trata como reuso.
        revocado = self.db.execute(
            update(RefreshToken)
            .where(RefreshToken.id == record.id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=_now())
            .execution_options(synchronize_session=False)
        ).rowcount
        if revocado != 1:
            self._detectar_reuso(record)

        if record.user_type == "admin":
            if user is None or user.estado != "activo":
                self.db.commit()
                raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuario no activo.")
            return self._issue_tokens(user_id=user.id, user_type="admin", rol=user.rol, empresa_id=None)

        if user is None or user.estado != "activo" or empresa_suspendida(self.db, user.empresa_id):
            self.db.commit()
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuario no activo.")
        tokens = self._issue_tokens(user_id=user.id, user_type="tenant", rol="tenant", empresa_id=user.empresa_id)
        tokens.debe_cambiar_password = user.debe_cambiar_password
        return tokens

    def _detectar_reuso(self, record: RefreshToken):
        # El token ya fue usado/rotado -- si alguien lo reutiliza es senal de
        # que fue robado (el legitimo ya recibio uno nuevo). Se revocan todas
        # las sesiones activas del usuario en vez de solo rechazar este intento.
        #
        # Excepto si se roto hace segundos: eso es el mismo navegador (dos
        # pestanas, o varias requests que vencieron a la vez) canjeando el
        # token en paralelo, no un robo. Se rechaza sin cerrar las sesiones;
        # quien roba un token no gana nada con esto (igual recibe 401).
        revocado_en = self.db.scalar(select(RefreshToken.revoked_at).where(RefreshToken.id == record.id))
        if revocado_en is not None and _now_ts() - revocado_en.timestamp() < GRACIA_CANJE_PARALELO_SEGUNDOS:
            self.db.commit()
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token invalido o expirado.")
        self._revoke_all_refresh_tokens(user_id=record.user_id, user_type=record.user_type)
        self.db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token invalido o expirado.")

    def _revoke_all_refresh_tokens(self, *, user_id: uuid.UUID, user_type: str) -> None:
        activos = (
            self.db.query(RefreshToken)
            .filter(
                RefreshToken.user_id == user_id,
                RefreshToken.user_type == user_type,
                RefreshToken.revoked_at.is_(None),
            )
            .all()
        )
        for token in activos:
            token.revoked_at = _now()
            self.db.add(token)

    def _eliminar_refresh_tokens(self, *, user_id: uuid.UUID, user_type: str) -> None:
        """Al cambiar o recuperar la contrasena se borran (no se marcan como
        revocados) todos los refresh tokens del usuario: un token viejo debe
        dar 401 sin disparar la deteccion de reuso de refresh(), que revocaria
        tambien la sesion nueva de quien acaba de cambiar la clave."""
        self.db.query(RefreshToken).filter(
            RefreshToken.user_id == user_id,
            RefreshToken.user_type == user_type,
        ).delete(synchronize_session=False)

    def logout(self, refresh_token: str) -> None:
        token_hash = hash_opaque_token(refresh_token)
        record = self.db.query(RefreshToken).filter(RefreshToken.token_hash == token_hash).one_or_none()
        if record is not None and record.revoked_at is None:
            record.revoked_at = _now()
            self.db.add(record)
            self.db.commit()

    def forgot_password(self, email: str, user_type: str) -> None:
        model = UsuarioAdmin if user_type == "admin" else UsuarioEmpresa
        user = self.db.query(model).filter(model.email == email).one_or_none()
        if user is None:
            # No revelar si el correo existe o no.
            return

        tokens_previos = (
            self.db.query(PasswordResetToken)
            .filter(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.user_type == user_type,
                PasswordResetToken.used_at.is_(None),
            )
            .all()
        )
        for token in tokens_previos:
            token.used_at = _now()
            self.db.add(token)

        reset_plain = generate_opaque_token()
        self.db.add(
            PasswordResetToken(
                user_id=user.id,
                user_type=user_type,
                token_hash=hash_opaque_token(reset_plain),
                expires_at=reset_token_expiry(),
            )
        )
        self.db.commit()

        # En development se deja ademas el token en el log del servidor a modo
        # dev-mode (conveniencia local, no requiere Resend configurado). En
        # production NUNCA se loguea el token en claro (cualquiera con acceso a
        # los logs podria resetear la contrasena de cualquier usuario).
        if self.environment == "production":
            logger.info("Password reset requested for %s (%s)", email, user_type)
        else:
            logger.info("Password reset token for %s (%s): %s", email, user_type, reset_plain)

        settings = get_settings()
        base_url = settings.admin_app_url if user_type == "admin" else settings.user_app_url
        reset_url = f"{base_url}/reset-password?token={reset_plain}"
        subject, html = plantilla_reset_password(user.nombre, reset_url)
        try:
            self.email_client.send(to=user.email, subject=subject, html=html)
        except EmailSendError as exc:
            logger.error("No se pudo enviar el correo de reset a %s: %s", email, exc)

    def reset_password(self, token: str, new_password: str) -> None:
        token_hash = hash_opaque_token(token)
        record = self.db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == token_hash).one_or_none()

        if record is None or record.used_at is not None or record.expires_at.timestamp() < _now_ts():
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Token de recuperacion invalido o expirado.")

        model = UsuarioAdmin if record.user_type == "admin" else UsuarioEmpresa
        # Mismo lock que refresh: un canje en curso termina antes del borrado
        # de tokens (y su token nuevo tambien se borra) o falla despues.
        user = self.db.get(model, record.user_id, with_for_update=True, populate_existing=True)
        if user is None:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Token de recuperacion invalido o expirado.")

        user.password_hash = hash_password(new_password)
        record.used_at = _now()
        # Recuperar la cuenta debe cerrar cualquier sesion abierta: si alguien
        # robo un refresh token, el reset es justamente como se le corta el
        # acceso (hallazgo de la auditoria de seguridad run-1).
        self._eliminar_refresh_tokens(user_id=user.id, user_type=record.user_type)
        self.db.add_all([user, record])
        self.db.commit()

    def change_password(self, user_id: uuid.UUID, current_password: str, new_password: str) -> TokenResponse:
        """Cambio de contrasena con sesion activa (usado por el onboarding de
        tenant con clave temporal) -- a diferencia de reset_password, exige
        conocer la contrasena actual en vez de un token por correo.

        Revoca todas las sesiones del usuario (igual que reset_password) y
        devuelve un par de tokens nuevo para que quien cambio la clave siga
        con sesion sin depender de un refresh token ya revocado."""
        user = self.db.get(UsuarioEmpresa, user_id, with_for_update=True, populate_existing=True)
        if user is None or not verify_password(current_password, user.password_hash):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Contrasena actual incorrecta.")

        user.password_hash = hash_password(new_password)
        user.debe_cambiar_password = False
        self._eliminar_refresh_tokens(user_id=user.id, user_type="tenant")
        self.db.add(user)
        self.db.commit()
        return self._issue_tokens(user_id=user.id, user_type="tenant", rol="tenant", empresa_id=user.empresa_id)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _now_ts() -> float:
    return _now().timestamp()
