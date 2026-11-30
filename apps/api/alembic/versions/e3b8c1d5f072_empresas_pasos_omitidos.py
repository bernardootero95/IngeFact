"""empresas: pasos omitidos del checklist de primeros pasos

Revision ID: e3b8c1d5f072
Revises: b7d4e2a9c831
Create Date: 2026-11-30 10:00:00

Lista (JSONB) de los pasos del checklist que la empresa decidio omitir, p. ej.
una empresa que solo usa aceptacion de facturas recibidas omite resolucion,
clientes, productos y primera factura.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "e3b8c1d5f072"
down_revision: Union[str, None] = "b7d4e2a9c831"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "empresas",
        sa.Column(
            "pasos_omitidos",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )


def downgrade() -> None:
    op.drop_column("empresas", "pasos_omitidos")
