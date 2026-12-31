"""punto de venta: planes, bolsas, cajas, historial y codigo de barras

Revision ID: e7a2c9d4b618
Revises: d1f4a7b3e986
Create Date: 2026-12-30 18:00:00

Los paquetes que ya existen quedan como `documentos`, con su mismo cupo y su
mismo conteo. Las resoluciones que ya existen siguen siendo las de la oficina.
"""
from typing import Sequence, Union
from uuid import uuid4

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "e7a2c9d4b618"
down_revision: Union[str, None] = "d1f4a7b3e986"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)
TABLAS_CON_CANTIDAD = ("factura_lineas", "cotizacion_lineas", "nota_credito_lineas", "nota_debito_lineas")

PLANES = (("Pequeña", 600, 420000), ("Mediana", 2000, 1000000), ("Grande", 7000, 3000000))
BOLSAS = (("Bolsa de 500 documentos", 500, 20000), ("Bolsa de 1.000 documentos", 1000, 35000))


def _fecha(nombre: str) -> sa.Column:
    return sa.Column(nombre, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    planes = op.create_table(
        "planes_punto_venta",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("nombre", sa.String(100), nullable=False, unique=True),
        sa.Column("descripcion", sa.String(300)),
        sa.Column("documentos_mes", sa.Integer(), nullable=False),
        sa.Column("precio_anual", sa.Numeric(14, 2), nullable=False),
        sa.Column("max_cajas", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("max_sedes", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("activo", sa.Boolean(), nullable=False, server_default="true"),
        _fecha("creado"),
        _fecha("actualizado"),
        sa.CheckConstraint("documentos_mes > 0", name="ck_planes_punto_venta_documentos"),
        sa.CheckConstraint("precio_anual >= 0", name="ck_planes_punto_venta_precio"),
        sa.CheckConstraint("max_cajas > 0 AND max_sedes > 0", name="ck_planes_punto_venta_limites"),
    )
    bolsas = op.create_table(
        "bolsas_catalogo",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("nombre", sa.String(100), nullable=False, unique=True),
        sa.Column("cantidad", sa.Integer(), nullable=False),
        sa.Column("precio", sa.Numeric(14, 2), nullable=False),
        sa.Column("activo", sa.Boolean(), nullable=False, server_default="true"),
        _fecha("creado"),
        _fecha("actualizado"),
        sa.CheckConstraint("cantidad > 0", name="ck_bolsas_catalogo_cantidad"),
        sa.CheckConstraint("precio >= 0", name="ck_bolsas_catalogo_precio"),
    )
    op.bulk_insert(planes, [{"id": uuid4(), "nombre": n, "documentos_mes": d, "precio_anual": p} for n, d, p in PLANES])
    op.bulk_insert(bolsas, [{"id": uuid4(), "nombre": n, "cantidad": c, "precio": p} for n, c, p in BOLSAS])

    op.create_table(
        "bolsas_empresa",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("empresa_id", UUID, sa.ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False),
        sa.Column("nombre", sa.String(100), nullable=False),
        sa.Column("cantidad", sa.Integer(), nullable=False),
        sa.Column("consumida", sa.Integer(), nullable=False, server_default="0"),
        _fecha("creado"),
        sa.CheckConstraint("consumida >= 0 AND consumida <= cantidad", name="ck_bolsas_empresa_consumida"),
    )
    op.create_index("ix_bolsas_empresa_empresa_id", "bolsas_empresa", ["empresa_id"])
    op.create_table(
        "cajas",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("empresa_id", UUID, sa.ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False),
        sa.Column("nombre", sa.String(100), nullable=False),
        _fecha("creado"),
        sa.UniqueConstraint("empresa_id", "nombre", name="uq_cajas_empresa_nombre"),
    )
    op.create_table(
        "historial_empresas",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("empresa_id", UUID, sa.ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False),
        sa.Column("admin_id", UUID, sa.ForeignKey("usuarios_admin.id", ondelete="SET NULL")),
        sa.Column("admin_email", sa.String(200)),
        sa.Column("accion", sa.String(40), nullable=False),
        sa.Column("detalle", postgresql.JSONB(), nullable=False, server_default="{}"),
        _fecha("creado"),
    )
    op.create_index("ix_historial_empresas_empresa_creado", "historial_empresas", ["empresa_id", "creado"])

    op.add_column("suscripciones", sa.Column("producto", sa.String(20), nullable=False, server_default="documentos"))
    op.add_column(
        "suscripciones", sa.Column("plan_id", UUID, sa.ForeignKey("planes_punto_venta.id", ondelete="SET NULL"))
    )
    op.add_column("suscripciones", sa.Column("plan_nombre", sa.String(100)))
    op.add_column("suscripciones", sa.Column("max_cajas", sa.Integer()))
    op.add_column("suscripciones", sa.Column("max_sedes", sa.Integer()))
    op.add_column("suscripciones", sa.Column("bolsas_desde", sa.DateTime(timezone=True)))
    op.add_column("suscripciones", sa.Column("alerta_cuota_mes", sa.Date()))
    op.drop_index("ix_suscripciones_empresa_activa", table_name="suscripciones")
    op.create_index(
        "ix_suscripciones_empresa_activa",
        "suscripciones",
        ["empresa_id", "producto"],
        unique=True,
        postgresql_where=sa.text("estado = 'activa'"),
    )

    op.add_column("ventas_paquetes", sa.Column("producto", sa.String(20), nullable=False, server_default="documentos"))
    op.add_column("ventas_paquetes", sa.Column("es_bolsa", sa.Boolean(), nullable=False, server_default="false"))
    op.add_column("ventas_paquetes", sa.Column("nombre", sa.String(100)))

    op.add_column("facturas", sa.Column("caja_id", UUID, sa.ForeignKey("cajas.id")))
    op.create_index("ix_facturas_caja_id", "facturas", ["caja_id"])

    op.add_column("resoluciones_dian", sa.Column("caja_id", UUID, sa.ForeignKey("cajas.id", ondelete="CASCADE")))
    op.drop_constraint("resoluciones_dian_empresa_id_key", "resoluciones_dian", type_="unique")
    op.create_index(
        "uq_resoluciones_dian_empresa_oficina",
        "resoluciones_dian",
        ["empresa_id"],
        unique=True,
        postgresql_where=sa.text("caja_id IS NULL"),
    )
    op.create_index("uq_resoluciones_dian_caja", "resoluciones_dian", ["caja_id"], unique=True)

    op.add_column("productos", sa.Column("codigo_barras", sa.String(50)))
    op.create_index(
        "ix_productos_empresa_codigo_barras_activo",
        "productos",
        ["empresa_id", "codigo_barras"],
        unique=True,
        postgresql_where=sa.text("eliminado IS NULL AND codigo_barras IS NOT NULL"),
    )
    for tabla in TABLAS_CON_CANTIDAD:
        op.alter_column(tabla, "cantidad", type_=sa.Numeric(13, 3), existing_type=sa.Numeric(12, 2))


def downgrade() -> None:
    # Vuelve a un solo paquete y una sola resolucion por empresa: los de
    # Punto de venta se pierden. No se permite si ya hay facturas de caja,
    # porque quedarian contando en el cupo de Documentos.
    if op.get_bind().execute(sa.text("SELECT EXISTS (SELECT 1 FROM facturas WHERE caja_id IS NOT NULL)")).scalar():
        raise RuntimeError("Hay facturas de Punto de venta: no se puede deshacer esta migracion.")
    for tabla in TABLAS_CON_CANTIDAD:
        op.alter_column(tabla, "cantidad", type_=sa.Numeric(12, 2), existing_type=sa.Numeric(13, 3))
    op.drop_index("ix_productos_empresa_codigo_barras_activo", table_name="productos")
    op.drop_column("productos", "codigo_barras")
    op.execute("DELETE FROM resoluciones_dian WHERE caja_id IS NOT NULL")
    op.drop_index("uq_resoluciones_dian_caja", table_name="resoluciones_dian")
    op.drop_index("uq_resoluciones_dian_empresa_oficina", table_name="resoluciones_dian")
    op.drop_column("resoluciones_dian", "caja_id")
    op.create_unique_constraint("resoluciones_dian_empresa_id_key", "resoluciones_dian", ["empresa_id"])
    op.drop_index("ix_facturas_caja_id", table_name="facturas")
    op.drop_column("facturas", "caja_id")
    op.execute("DELETE FROM ventas_paquetes WHERE producto <> 'documentos'")
    for columna in ("nombre", "es_bolsa", "producto"):
        op.drop_column("ventas_paquetes", columna)
    op.execute("DELETE FROM suscripciones WHERE producto <> 'documentos'")
    op.drop_index("ix_suscripciones_empresa_activa", table_name="suscripciones")
    for columna in ("alerta_cuota_mes", "bolsas_desde", "max_sedes", "max_cajas", "plan_nombre", "plan_id", "producto"):
        op.drop_column("suscripciones", columna)
    op.create_index(
        "ix_suscripciones_empresa_activa",
        "suscripciones",
        ["empresa_id"],
        unique=True,
        postgresql_where=sa.text("estado = 'activa'"),
    )
    for tabla in ("historial_empresas", "cajas", "bolsas_empresa", "bolsas_catalogo", "planes_punto_venta"):
        op.drop_table(tabla)
