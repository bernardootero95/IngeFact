"""compras: facturas de proveedor que entran al inventario

Revision ID: c9d4f2a81b57
Revises: b5c8e1f72a30
Create Date: 2027-01-02 09:00:00

Crea tablas vacias y columnas nulas o con valor por defecto; no cambia datos.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "c9d4f2a81b57"
down_revision: Union[str, None] = "b5c8e1f72a30"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)
TIPOS_ANTES = "tipo IN ('inicial', 'ajuste', 'venta', 'devolucion')"
TIPOS_AHORA = "tipo IN ('inicial', 'ajuste', 'venta', 'devolucion', 'compra', 'anulacion_compra')"


def _ref(nombre: str, destino: str, *, nullable: bool = False, ondelete: str = "CASCADE") -> sa.Column:
    return sa.Column(nombre, UUID, sa.ForeignKey(f"{destino}.id", ondelete=ondelete), nullable=nullable)


def _fecha(nombre: str) -> sa.Column:
    return sa.Column(nombre, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _dinero(nombre: str) -> sa.Column:
    return sa.Column(nombre, sa.Numeric(16, 2), nullable=False, server_default="0")


def upgrade() -> None:
    op.create_table(
        "compras",
        sa.Column("id", UUID, primary_key=True),
        _ref("empresa_id", "empresas"),
        _ref("proveedor_id", "proveedores", nullable=True, ondelete="SET NULL"),
        sa.Column("proveedor_nombre", sa.String(255), nullable=False),
        sa.Column("proveedor_nit", sa.String(50), nullable=False),
        sa.Column("numero", sa.String(50)),
        sa.Column("numero_clave", sa.String(50)),
        sa.Column("cufe", sa.String(200)),
        sa.Column("fecha", sa.Date(), nullable=False),
        sa.Column("estado", sa.String(20), nullable=False, server_default="borrador"),
        sa.Column("costos_con_iva", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("iva_en_costo", sa.Boolean(), nullable=False, server_default="false"),
        _dinero("descuento"),
        _dinero("cargos"),
        _dinero("subtotal"),
        _dinero("iva"),
        _dinero("otros_impuestos"),
        _dinero("total"),
        sa.Column("total_documento", sa.Numeric(16, 2)),
        sa.Column("notas", sa.String(500)),
        sa.Column("motivo_anulacion", sa.String(300)),
        _ref("usuario_id", "usuarios_empresas", nullable=True, ondelete="SET NULL"),
        sa.Column("confirmada", sa.DateTime(timezone=True)),
        sa.Column("anulada", sa.DateTime(timezone=True)),
        _fecha("creado"),
        _fecha("actualizado"),
        sa.CheckConstraint("estado IN ('borrador', 'confirmada', 'anulada')", name="ck_compras_estado"),
    )
    op.create_index("ix_compras_empresa_fecha", "compras", ["empresa_id", "fecha"])
    vigente = sa.text("estado <> 'anulada'")
    op.create_index(
        "uq_compras_numero", "compras", ["empresa_id", "proveedor_nit", "numero_clave"], unique=True,
        postgresql_where=vigente,
    )
    op.create_index("uq_compras_cufe", "compras", ["empresa_id", "cufe"], unique=True, postgresql_where=vigente)

    op.create_table(
        "compra_lineas",
        sa.Column("id", UUID, primary_key=True),
        _ref("compra_id", "compras"),
        sa.Column("posicion", sa.Integer(), nullable=False),
        _ref("producto_id", "productos", nullable=True, ondelete="SET NULL"),
        sa.Column("descripcion", sa.String(500), nullable=False),
        sa.Column("codigo_proveedor", sa.String(100)),
        sa.Column("codigo_barras", sa.String(100)),
        sa.Column("sin_inventario", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("cantidad", sa.Numeric(14, 3), nullable=False),
        sa.Column("unidades_por_empaque", sa.Numeric(14, 3), nullable=False, server_default="1"),
        sa.Column("costo", sa.Numeric(18, 4), nullable=False),
        sa.Column("tarifa_iva", sa.Numeric(5, 2), nullable=False, server_default="0"),
        _dinero("subtotal"),
        _dinero("iva"),
        _dinero("otros_impuestos"),
        sa.Column("precio_unitario", sa.Numeric(18, 4)),
        sa.Column("costo_unitario", sa.Numeric(18, 4)),
        sa.Column("anterior", postgresql.JSONB()),
        sa.CheckConstraint("cantidad > 0 AND unidades_por_empaque > 0", name="ck_compra_lineas_cantidad"),
        sa.CheckConstraint("costo >= 0 AND subtotal >= 0", name="ck_compra_lineas_costo"),
    )
    op.create_index("ix_compra_lineas_compra_id", "compra_lineas", ["compra_id"])
    op.create_index("ix_compra_lineas_producto_id", "compra_lineas", ["producto_id"])

    op.create_table(
        "productos_proveedor",
        sa.Column("id", UUID, primary_key=True),
        _ref("empresa_id", "empresas"),
        sa.Column("proveedor_nit", sa.String(50), nullable=False),
        sa.Column("clave", sa.String(64), nullable=False),
        _ref("producto_id", "productos", nullable=True),
        sa.Column("unidades_por_empaque", sa.Numeric(14, 3), nullable=False, server_default="1"),
        sa.Column("sin_inventario", sa.Boolean(), nullable=False, server_default="false"),
        sa.UniqueConstraint("empresa_id", "proveedor_nit", "clave", name="uq_productos_proveedor_clave"),
    )
    op.create_index("ix_productos_proveedor_producto_id", "productos_proveedor", ["producto_id"])

    op.add_column("lotes_inventario", sa.Column("anulado", sa.Boolean(), nullable=False, server_default="false"))
    op.add_column("movimientos_inventario", _ref("compra_id", "compras", nullable=True))
    op.add_column("movimientos_inventario", _ref("compra_linea_id", "compra_lineas", nullable=True))
    op.create_index("ix_movimientos_inventario_compra_id", "movimientos_inventario", ["compra_id"])
    op.create_index(
        "uq_movimientos_inventario_compra_linea", "movimientos_inventario", ["compra_linea_id", "tipo"], unique=True
    )
    op.drop_constraint("ck_movimientos_inventario_tipo", "movimientos_inventario", type_="check")
    op.create_check_constraint("ck_movimientos_inventario_tipo", "movimientos_inventario", TIPOS_AHORA)


def downgrade() -> None:
    # Los movimientos de compras no caben en el esquema anterior: pasan a ser ajustes.
    op.drop_constraint("ck_movimientos_inventario_tipo", "movimientos_inventario", type_="check")
    op.drop_index("uq_movimientos_inventario_compra_linea", "movimientos_inventario")
    op.execute(
        "UPDATE movimientos_inventario SET motivo = CASE tipo WHEN 'compra' THEN 'entrada' ELSE 'devolucion_proveedor' END, "
        "tipo = 'ajuste' WHERE tipo IN ('compra', 'anulacion_compra')"
    )
    op.create_check_constraint("ck_movimientos_inventario_tipo", "movimientos_inventario", TIPOS_ANTES)
    op.drop_column("movimientos_inventario", "compra_linea_id")
    op.drop_column("movimientos_inventario", "compra_id")
    op.drop_column("lotes_inventario", "anulado")
    for tabla in ("productos_proveedor", "compra_lineas", "compras"):
        op.drop_table(tabla)
