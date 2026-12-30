"""cotizaciones: ofertas que se pueden convertir en factura

Revision ID: d1f4a7b3e986
Revises: c8e5b2f7a914
Create Date: 2026-12-29 21:00:00

Solo crea tablas nuevas: no toca datos existentes.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "d1f4a7b3e986"
down_revision: Union[str, None] = "c8e5b2f7a914"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "cotizaciones",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("empresa_id", UUID, sa.ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False),
        sa.Column("cliente_id", UUID, sa.ForeignKey("clientes.id"), nullable=False),
        sa.Column("fecha", sa.Date(), nullable=False),
        sa.Column("valida_hasta", sa.Date(), nullable=False),
        sa.Column("consecutivo", sa.Integer()),
        sa.Column("numero_completo", sa.String(30)),
        sa.Column("fecha_emision", sa.DateTime(timezone=True)),
        sa.Column("estado", sa.String(20), nullable=False),
        sa.Column("subtotal", sa.Numeric(14, 2), nullable=False),
        sa.Column("total_impuestos", sa.Numeric(14, 2), nullable=False),
        sa.Column("total", sa.Numeric(14, 2), nullable=False),
        sa.Column("notas", sa.Text()),
        sa.Column("condiciones", sa.Text()),
        sa.Column("factura_id", UUID, sa.ForeignKey("facturas.id", ondelete="SET NULL"), unique=True),
        sa.Column("creado", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("actualizado", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("eliminado", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "estado IN ('borrador', 'emitida', 'aceptada', 'rechazada')", name="ck_cotizaciones_estado"
        ),
        sa.CheckConstraint("valida_hasta >= fecha", name="ck_cotizaciones_validez"),
    )
    op.create_index(
        "ix_cotizaciones_empresa_consecutivo", "cotizaciones", ["empresa_id", "consecutivo"], unique=True
    )
    op.create_index("ix_cotizaciones_empresa_fecha_emision", "cotizaciones", ["empresa_id", "fecha_emision"])
    op.create_table(
        "cotizacion_lineas",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("cotizacion_id", UUID, sa.ForeignKey("cotizaciones.id", ondelete="CASCADE"), nullable=False),
        sa.Column("producto_id", UUID, sa.ForeignKey("productos.id"), nullable=False),
        sa.Column("orden", sa.Integer(), nullable=False),
        sa.Column("codigo", sa.String(50)),
        sa.Column("descripcion", sa.String(255), nullable=False),
        sa.Column("unidad_medida", sa.String(50), nullable=False),
        sa.Column("cantidad", sa.Numeric(12, 2), nullable=False),
        sa.Column("precio_unitario", sa.Numeric(14, 2), nullable=False),
        sa.Column("tributo", sa.String(50)),
        sa.Column("tarifa_impuesto", sa.Numeric(5, 2), nullable=False),
        sa.Column("subtotal_linea", sa.Numeric(14, 2), nullable=False),
        sa.Column("valor_impuesto_excluido", sa.Numeric(14, 2), nullable=False),
        sa.Column("impuesto_linea", sa.Numeric(14, 2), nullable=False),
        sa.Column("total_linea", sa.Numeric(14, 2), nullable=False),
        sa.CheckConstraint("cantidad > 0", name="ck_cotizacion_lineas_cantidad_positiva"),
        sa.CheckConstraint("precio_unitario >= 0", name="ck_cotizacion_lineas_precio_no_negativo"),
        sa.CheckConstraint(
            "valor_impuesto_excluido >= 0 AND valor_impuesto_excluido <= subtotal_linea",
            name="ck_cotizacion_lineas_valor_impuesto_excluido_rango",
        ),
    )
    op.create_index("ix_cotizacion_lineas_cotizacion", "cotizacion_lineas", ["cotizacion_id"])
    op.create_table(
        "consecutivos_cotizaciones",
        sa.Column("empresa_id", UUID, sa.ForeignKey("empresas.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("consecutivo_actual", sa.Integer(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("consecutivos_cotizaciones")
    op.drop_table("cotizacion_lineas")
    op.drop_table("cotizaciones")
