"""conciliaciones_alegra: costo real del servidor por mes

Revision ID: a6d1f3c8e270
Revises: f4c7a2e9b158
Create Date: 2026-12-05 10:00:00

Lo que costo el servidor en el mes (COP); vacio = se usa el estimado.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "a6d1f3c8e270"
down_revision: Union[str, None] = "f4c7a2e9b158"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("conciliaciones_alegra", sa.Column("costo_servidor", sa.Numeric(precision=14, scale=2), nullable=True))


def downgrade() -> None:
    op.drop_column("conciliaciones_alegra", "costo_servidor")
