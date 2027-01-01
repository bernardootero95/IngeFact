"""inventario: existencias, movimientos, lotes y costo real de cada salida

Revision ID: b5c8e1f72a30
Revises: e7a2c9d4b618
Create Date: 2027-01-01 12:00:00

Solo crea tablas vacias y una columna con valor por defecto: ningun producto
maneja existencias hasta que la empresa escriba su cantidad inicial.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "b5c8e1f72a30"
down_revision: Union[str, None] = "e7a2c9d4b618"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)


def _ref(nombre: str, destino: str, *, nullable: bool = False, ondelete: str = "CASCADE") -> sa.Column:
    return sa.Column(nombre, UUID, sa.ForeignKey(f"{destino}.id", ondelete=ondelete), nullable=nullable)


def _creado() -> sa.Column:
    return sa.Column("creado", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _orden() -> sa.Column:
    return sa.Column("orden", sa.BigInteger(), sa.Identity(always=True), nullable=False)


def upgrade() -> None:
    op.add_column(
        "empresas", sa.Column("vender_sin_existencias", sa.Boolean(), nullable=False, server_default="true")
    )
    op.create_table(
        "existencias",
        sa.Column("producto_id", UUID, sa.ForeignKey("productos.id", ondelete="CASCADE"), primary_key=True),
        _ref("empresa_id", "empresas"),
        sa.Column("activa", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("cantidad", sa.Numeric(14, 3), nullable=False, server_default="0"),
        sa.Column("minima", sa.Numeric(14, 3)),
        sa.Column("ultimo_costo", sa.Numeric(16, 4), nullable=False, server_default="0"),
        sa.Column("desde", sa.DateTime(timezone=True), nullable=False),
        _creado(),
    )
    op.create_index("ix_existencias_empresa_id", "existencias", ["empresa_id"])

    op.create_table(
        "movimientos_inventario",
        sa.Column("id", UUID, primary_key=True),
        _orden(),
        _ref("empresa_id", "empresas"),
        _ref("producto_id", "productos"),
        sa.Column("tipo", sa.String(20), nullable=False),
        sa.Column("motivo", sa.String(30)),
        sa.Column("nota", sa.String(300)),
        sa.Column("cantidad", sa.Numeric(14, 3), nullable=False),
        sa.Column("saldo", sa.Numeric(14, 3), nullable=False),
        sa.Column("costo_total", sa.Numeric(18, 2), nullable=False),
        _ref("factura_id", "facturas", nullable=True),
        _ref("factura_linea_id", "factura_lineas", nullable=True),
        _ref("nota_credito_id", "notas_credito", nullable=True),
        _ref("nota_credito_linea_id", "nota_credito_lineas", nullable=True),
        _ref("usuario_id", "usuarios_empresas", nullable=True, ondelete="SET NULL"),
        _creado(),
        sa.CheckConstraint(
            "tipo IN ('inicial', 'ajuste', 'venta', 'devolucion')", name="ck_movimientos_inventario_tipo"
        ),
        sa.CheckConstraint("cantidad <> 0", name="ck_movimientos_inventario_cantidad"),
    )
    op.create_index("ix_movimientos_inventario_producto_orden", "movimientos_inventario", ["producto_id", "orden"])
    for columna in ("empresa_id", "factura_id", "nota_credito_id"):
        op.create_index(f"ix_movimientos_inventario_{columna}", "movimientos_inventario", [columna])
    op.create_index(
        "uq_movimientos_inventario_factura_linea",
        "movimientos_inventario",
        ["factura_linea_id"],
        unique=True,
        postgresql_where=sa.text("nota_credito_linea_id IS NULL"),
    )
    op.create_index(
        "uq_movimientos_inventario_nota_linea", "movimientos_inventario", ["nota_credito_linea_id"], unique=True
    )

    op.create_table(
        "lotes_inventario",
        sa.Column("id", UUID, primary_key=True),
        _orden(),
        _ref("empresa_id", "empresas"),
        _ref("producto_id", "productos"),
        _ref("movimiento_id", "movimientos_inventario"),
        sa.Column("cantidad_inicial", sa.Numeric(14, 3), nullable=False),
        sa.Column("cantidad", sa.Numeric(14, 3), nullable=False),
        sa.Column("costo_unitario", sa.Numeric(16, 4), nullable=False),
        _creado(),
        sa.CheckConstraint("cantidad >= 0", name="ck_lotes_inventario_cantidad"),
        sa.CheckConstraint("costo_unitario >= 0", name="ck_lotes_inventario_costo"),
    )
    op.create_index("ix_lotes_inventario_producto_orden", "lotes_inventario", ["producto_id", "orden"])
    op.create_index("ix_lotes_inventario_empresa_id", "lotes_inventario", ["empresa_id"])
    op.create_index("ix_lotes_inventario_movimiento_id", "lotes_inventario", ["movimiento_id"])

    op.create_table(
        "consumos_lote",
        sa.Column("id", UUID, primary_key=True),
        _orden(),
        _ref("producto_id", "productos"),
        _ref("movimiento_id", "movimientos_inventario"),
        _ref("lote_id", "lotes_inventario", nullable=True),
        sa.Column("cantidad", sa.Numeric(14, 3), nullable=False),
        sa.Column("devuelta", sa.Numeric(14, 3), nullable=False, server_default="0"),
        sa.Column("costo_unitario", sa.Numeric(16, 4), nullable=False),
        sa.CheckConstraint(
            "cantidad > 0 AND devuelta >= 0 AND devuelta <= cantidad", name="ck_consumos_lote_cantidad"
        ),
    )
    op.create_index("ix_consumos_lote_movimiento_id", "consumos_lote", ["movimiento_id"])
    op.create_index("ix_consumos_lote_lote_id", "consumos_lote", ["lote_id"])
    op.create_index(
        "ix_consumos_lote_pendientes",
        "consumos_lote",
        ["producto_id", "orden"],
        postgresql_where=sa.text("lote_id IS NULL"),
    )


def downgrade() -> None:
    for tabla in ("consumos_lote", "lotes_inventario", "movimientos_inventario", "existencias"):
        op.drop_table(tabla)
    op.drop_column("empresas", "vender_sin_existencias")
