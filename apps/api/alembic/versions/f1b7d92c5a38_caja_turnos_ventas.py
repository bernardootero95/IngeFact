"""caja: turnos, ventas, cola de envio a la DIAN y cambios de precio

Revision ID: f1b7d92c5a38
Revises: d3a8f6c10e24
Create Date: 2027-01-02 18:00:00

Crea tablas vacias y columnas nulas o con valor por defecto; no cambia datos.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "f1b7d92c5a38"
down_revision: Union[str, None] = "d3a8f6c10e24"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)
DINERO = sa.Numeric(16, 2)
PRECIO = sa.Numeric(14, 2)
INSTANTE = sa.DateTime(timezone=True)
MEDIOS = "medio IN ('efectivo', 'tarjeta_debito', 'tarjeta_credito', 'transferencia', 'nequi', 'daviplata')"
ESTADOS_ANTES = "estado IN ('borrador', 'enviada', 'aceptada', 'rechazada', 'anulada')"
ESTADOS = "estado IN ('borrador', 'pendiente', 'enviada', 'aceptada', 'rechazada', 'anulada')"


def _id() -> sa.Column:
    return sa.Column("id", UUID, primary_key=True)


def _ref(nombre: str, destino: str, *, nullable: bool = False, ondelete: str | None = "CASCADE") -> sa.Column:
    return sa.Column(nombre, UUID, sa.ForeignKey(f"{destino}.id", ondelete=ondelete), nullable=nullable)


def _usuario(nombre: str = "usuario_id") -> sa.Column:
    return _ref(nombre, "usuarios_empresas", nullable=True, ondelete="SET NULL")


def _ahora(nombre: str = "creado") -> sa.Column:
    return sa.Column(nombre, INSTANTE, server_default=sa.func.now(), nullable=False)


def _dinero(nombre: str, tipo=DINERO, nullable: bool = False) -> sa.Column:
    return sa.Column(nombre, tipo, nullable=nullable)


def _estados_factura(condicion: str) -> None:
    op.drop_constraint("ck_facturas_estado", "facturas", type_="check")
    op.create_check_constraint("ck_facturas_estado", "facturas", condicion)


def upgrade() -> None:
    _estados_factura(ESTADOS)
    op.add_column("cajas", sa.Column("consecutivo_remision", sa.Integer(), nullable=False, server_default="0"))

    op.create_table(
        "turnos",
        _id(),
        _ref("empresa_id", "empresas"),
        _ref("caja_id", "cajas"),
        _usuario(),
        _ahora("abierto"),
        _dinero("base"),
        sa.Column("cerrado", INSTANTE),
        _usuario("cerrado_por_id"),
        _dinero("efectivo_esperado", nullable=True),
        _dinero("efectivo_contado", nullable=True),
        sa.Column("nota_cierre", sa.String(300)),
        sa.CheckConstraint("base >= 0", name="ck_turnos_base"),
    )
    op.create_index("uq_turnos_abierto", "turnos", ["caja_id"], unique=True, postgresql_where=sa.text("cerrado IS NULL"))
    op.create_index("ix_turnos_empresa_abierto", "turnos", ["empresa_id", "abierto"])

    op.create_table(
        "movimientos_caja",
        _id(),
        _ref("empresa_id", "empresas"),
        _ref("turno_id", "turnos"),
        sa.Column("tipo", sa.String(10), nullable=False),
        _dinero("valor"),
        sa.Column("motivo", sa.String(200), nullable=False),
        _usuario(),
        _ahora(),
        sa.CheckConstraint("tipo IN ('entrada', 'salida')", name="ck_movimientos_caja_tipo"),
        sa.CheckConstraint("valor > 0", name="ck_movimientos_caja_valor"),
    )
    op.create_index("ix_movimientos_caja_turno", "movimientos_caja", ["turno_id"])

    op.create_table(
        "ventas",
        _id(),
        _ref("empresa_id", "empresas"),
        _ref("caja_id", "cajas", ondelete=None),
        _ref("turno_id", "turnos", ondelete=None),
        _ref("cliente_id", "clientes", ondelete=None),
        _usuario(),
        sa.Column("tipo", sa.String(10), nullable=False),
        sa.Column("numero", sa.String(30), nullable=False),
        _ref("factura_id", "facturas", nullable=True, ondelete=None),
        *(_dinero(c) for c in ("subtotal", "impuestos", "descuentos", "total", "a_credito")),
        sa.Column("vencimiento", sa.Date()),
        _dinero("cambio"),
        _ahora(),
        sa.CheckConstraint("tipo IN ('factura', 'remision')", name="ck_ventas_tipo"),
        sa.CheckConstraint("total > 0 AND a_credito >= 0 AND a_credito <= total", name="ck_ventas_valores"),
        sa.CheckConstraint("tipo <> 'factura' OR factura_id IS NOT NULL", name="ck_ventas_con_factura"),
    )
    op.create_index("uq_ventas_factura", "ventas", ["factura_id"], unique=True)
    op.create_index("uq_ventas_caja_numero", "ventas", ["caja_id", "tipo", "numero"], unique=True)
    op.create_index("ix_ventas_turno", "ventas", ["turno_id"])
    op.create_index("ix_ventas_empresa_creado", "ventas", ["empresa_id", "creado"])

    op.create_table(
        "venta_lineas",
        _id(),
        _ref("venta_id", "ventas"),
        sa.Column("orden", sa.Integer(), nullable=False),
        _ref("producto_id", "productos", ondelete=None),
        _ref("factura_linea_id", "factura_lineas", nullable=True, ondelete="SET NULL"),
        sa.Column("codigo", sa.String(50)),
        sa.Column("descripcion", sa.String(255), nullable=False),
        sa.Column("unidad_medida", sa.String(50), nullable=False),
        sa.Column("cantidad", sa.Numeric(13, 3), nullable=False),
        _dinero("precio", PRECIO),
        _dinero("descuento", PRECIO),
        sa.Column("tributo", sa.String(50)),
        sa.Column("tarifa_impuesto", sa.Numeric(5, 2), nullable=False),
        *(_dinero(c, PRECIO) for c in ("subtotal", "valor_impuesto_excluido", "impuesto", "total")),
        sa.CheckConstraint("cantidad > 0", name="ck_venta_lineas_cantidad"),
        sa.CheckConstraint("total > 0", name="ck_venta_lineas_total"),
    )
    op.create_index("ix_venta_lineas_venta", "venta_lineas", ["venta_id"])

    op.create_table(
        "venta_pagos",
        _id(),
        _ref("venta_id", "ventas"),
        sa.Column("orden", sa.Integer(), nullable=False),
        sa.Column("medio", sa.String(20), nullable=False),
        _dinero("valor"),
        sa.CheckConstraint(MEDIOS, name="ck_venta_pagos_medio"),
        sa.CheckConstraint("valor > 0", name="ck_venta_pagos_valor"),
    )
    op.create_index("ix_venta_pagos_venta", "venta_pagos", ["venta_id"])

    op.create_table(
        "cambios_precio",
        _id(),
        _ref("empresa_id", "empresas"),
        _ref("producto_id", "productos"),
        _ref("venta_id", "ventas", nullable=True),
        _usuario(),
        sa.Column("alcance", sa.String(10), nullable=False),
        _dinero("anterior", PRECIO),
        _dinero("nuevo", PRECIO),
        _ahora(),
        sa.CheckConstraint("alcance IN ('venta', 'producto')", name="ck_cambios_precio_alcance"),
    )
    op.create_index("ix_cambios_precio_empresa_creado", "cambios_precio", ["empresa_id", "creado"])

    op.create_table(
        "envios_dian",
        sa.Column("factura_id", UUID, sa.ForeignKey("facturas.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("clave", UUID, nullable=False),
        sa.Column("intentos", sa.Integer(), nullable=False, server_default="0"),
        _ahora("proximo"),
        sa.Column("error", sa.Text()),
    )
    op.create_index("ix_envios_dian_proximo", "envios_dian", ["proximo"])

    op.alter_column("cuentas_cobrar", "factura_id", existing_type=UUID, nullable=True)
    op.add_column("cuentas_cobrar", _ref("venta_id", "ventas", nullable=True))
    op.create_unique_constraint("uq_cuentas_cobrar_venta", "cuentas_cobrar", ["venta_id"])
    op.create_check_constraint(
        "ck_cuentas_cobrar_origen", "cuentas_cobrar", "factura_id IS NOT NULL OR venta_id IS NOT NULL"
    )

    op.add_column("movimientos_inventario", _ref("venta_id", "ventas", nullable=True))
    op.add_column("movimientos_inventario", _ref("venta_linea_id", "venta_lineas", nullable=True))
    op.create_index("ix_movimientos_inventario_venta_id", "movimientos_inventario", ["venta_id"])
    op.create_index(
        "uq_movimientos_inventario_venta_linea", "movimientos_inventario", ["venta_linea_id", "tipo"], unique=True
    )


def downgrade() -> None:
    """Solo si aun no hay ventas: falla antes que perder lo que deben las remisiones."""
    op.drop_column("movimientos_inventario", "venta_linea_id")
    op.drop_column("movimientos_inventario", "venta_id")
    op.drop_constraint("ck_cuentas_cobrar_origen", "cuentas_cobrar", type_="check")
    op.drop_column("cuentas_cobrar", "venta_id")
    op.alter_column("cuentas_cobrar", "factura_id", existing_type=UUID, nullable=False)
    for tabla in (
        "envios_dian", "cambios_precio", "venta_pagos", "venta_lineas", "ventas", "movimientos_caja", "turnos"
    ):
        op.drop_table(tabla)
    op.drop_column("cajas", "consecutivo_remision")
    _estados_factura(ESTADOS_ANTES)
