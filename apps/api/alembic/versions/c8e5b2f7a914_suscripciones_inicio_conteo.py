"""suscripciones: momento exacto desde el que cuentan los documentos

Revision ID: c8e5b2f7a914
Revises: a6d1f3c8e270
Create Date: 2026-12-22 15:00:00

Vacio = se cuenta desde el inicio del dia de fecha_inicio, como hasta ahora.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "c8e5b2f7a914"
down_revision: Union[str, None] = "a6d1f3c8e270"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("suscripciones", sa.Column("inicio_conteo", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("suscripciones", "inicio_conteo")
