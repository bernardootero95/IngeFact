"""conciliaciones_alegra: lo que Alegra facturo cada mes

Revision ID: f4c7a2e9b158
Revises: e3b8c1d5f072
Create Date: 2026-12-02 10:00:00

Una fila por mes ("AAAA-MM") con los documentos y el valor que Alegra le
cobro a IngeFact, para conciliarlos con los documentos emitidos registrados.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "f4c7a2e9b158"
down_revision: Union[str, None] = "e3b8c1d5f072"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "conciliaciones_alegra",
        sa.Column("mes", sa.String(length=7), nullable=False),
        sa.Column("documentos_facturados", sa.Integer(), nullable=True),
        sa.Column("valor_facturado", sa.Numeric(precision=14, scale=2), nullable=True),
        sa.Column("notas", sa.Text(), nullable=True),
        sa.Column("actualizado", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("mes"),
    )


def downgrade() -> None:
    op.drop_table("conciliaciones_alegra")
