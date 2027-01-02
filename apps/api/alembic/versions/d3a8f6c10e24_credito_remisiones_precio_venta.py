"""credito por cliente, configuracion de remisiones y precio de venta con IVA

Revision ID: d3a8f6c10e24
Revises: c9d4f2a81b57
Create Date: 2027-01-02 15:00:00

Crea tablas vacias y columnas nulas o con valor por defecto; no cambia datos.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "d3a8f6c10e24"
down_revision: Union[str, None] = "c9d4f2a81b57"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)
DINERO = sa.Numeric(16, 2)
MEDIOS = "medio IN ('efectivo', 'tarjeta_debito', 'tarjeta_credito', 'transferencia', 'nequi', 'daviplata')"


def _ref(nombre: str, destino: str, *, nullable: bool = False, ondelete: str | None = "CASCADE") -> sa.Column:
    return sa.Column(nombre, UUID, sa.ForeignKey(f"{destino}.id", ondelete=ondelete), nullable=nullable)


def _creado() -> sa.Column:
    return sa.Column("creado", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.add_column("productos", sa.Column("precio_venta", sa.Numeric(14, 2)))
    op.add_column(
        "empresas", sa.Column("remisiones_activas", sa.Boolean(), nullable=False, server_default="false")
    )
    op.add_column("empresas", sa.Column("control_credito", sa.Boolean(), nullable=False, server_default="false"))
    op.add_column("clientes", sa.Column("credito_activo", sa.Boolean(), nullable=False, server_default="false"))
    op.add_column("clientes", sa.Column("credito_cupo", DINERO))
    op.add_column("clientes", sa.Column("credito_plazo_dias", sa.Integer()))

    op.create_table(
        "cuentas_cobrar",
        sa.Column("id", UUID, primary_key=True),
        _ref("empresa_id", "empresas"),
        _ref("cliente_id", "clientes", ondelete=None),
        _ref("factura_id", "facturas"),
        sa.Column("fecha", sa.Date(), nullable=False),
        sa.Column("vencimiento", sa.Date(), nullable=False),
        sa.Column("valor", DINERO, nullable=False),
        _creado(),
        sa.CheckConstraint("valor > 0", name="ck_cuentas_cobrar_valor"),
        sa.UniqueConstraint("factura_id", name="uq_cuentas_cobrar_factura"),
    )
    op.create_index("ix_cuentas_cobrar_empresa_cliente", "cuentas_cobrar", ["empresa_id", "cliente_id"])

    op.create_table(
        "abonos",
        sa.Column("id", UUID, primary_key=True),
        _ref("empresa_id", "empresas"),
        _ref("cliente_id", "clientes", ondelete=None),
        sa.Column("fecha", sa.Date(), nullable=False),
        sa.Column("valor", DINERO, nullable=False),
        sa.Column("medio", sa.String(20), nullable=False),
        sa.Column("nota", sa.String(300)),
        _ref("usuario_id", "usuarios_empresas", nullable=True, ondelete="SET NULL"),
        _creado(),
        sa.Column("anulado", sa.DateTime(timezone=True)),
        sa.Column("motivo_anulacion", sa.String(300)),
        sa.CheckConstraint("valor > 0", name="ck_abonos_valor"),
        sa.CheckConstraint(MEDIOS, name="ck_abonos_medio"),
    )
    op.create_index("ix_abonos_empresa_cliente", "abonos", ["empresa_id", "cliente_id"])

    op.create_table(
        "abono_aplicaciones",
        sa.Column("id", UUID, primary_key=True),
        _ref("abono_id", "abonos"),
        _ref("cuenta_id", "cuentas_cobrar"),
        sa.Column("valor", DINERO, nullable=False),
        sa.CheckConstraint("valor > 0", name="ck_abono_aplicaciones_valor"),
        sa.UniqueConstraint("abono_id", "cuenta_id", name="uq_abono_aplicaciones"),
    )
    op.create_index("ix_abono_aplicaciones_cuenta", "abono_aplicaciones", ["cuenta_id"])


def downgrade() -> None:
    op.drop_table("abono_aplicaciones")
    op.drop_table("abonos")
    op.drop_table("cuentas_cobrar")
    for columna in ("credito_plazo_dias", "credito_cupo", "credito_activo"):
        op.drop_column("clientes", columna)
    op.drop_column("empresas", "control_credito")
    op.drop_column("empresas", "remisiones_activas")
    op.drop_column("productos", "precio_venta")
