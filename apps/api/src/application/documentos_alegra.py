"""Documentos que Alegra le factura a IngeFact, uno por fila.

Es la unica definicion de "documento cobrado por Alegra": la usan el conteo
del costo mensual (suscripcion_service.contar_documentos_alegra), el
historico del dashboard admin y la conciliacion contra la factura de Alegra.
Si cambia que cuenta, cambia aqui y todos quedan iguales.

Cuenta lo mismo que el cobro al tenant, salvo los eventos del receptor:
Alegra cobra CADA evento aceptado que transmitio IngeFact, el tenant paga
una vez por factura recibida."""

from datetime import datetime

from sqlalchemy import Select, String, case, cast, func, literal, select, union_all
from sqlalchemy.orm import Session

from src.domain.factura_recibida import ESTADOS_EVENTO_ACEPTADO, ORIGEN_INGEFACT
from src.infrastructure.db.models import (
    DocumentoSoporte,
    Empresa,
    EventoReceptor,
    Factura,
    FacturaRecibida,
    Nomina,
    NotaCredito,
    NotaDebito,
)

TIPO_FACTURA = "factura"
TIPO_NOTA_CREDITO = "nota_credito"
TIPO_NOTA_DEBITO = "nota_debito"
TIPO_DOCUMENTO_SOPORTE = "documento_soporte"
TIPO_NOMINA = "nomina"
TIPO_NOMINA_ANULACION = "nomina_anulacion"
TIPO_EVENTO = "evento"

TIPOS_DOCUMENTO_ALEGRA = (
    TIPO_FACTURA,
    TIPO_NOTA_CREDITO,
    TIPO_NOTA_DEBITO,
    TIPO_DOCUMENTO_SOPORTE,
    TIPO_NOMINA,
    TIPO_NOMINA_ANULACION,
    TIPO_EVENTO,
)

NOMBRE_TIPO = {
    TIPO_FACTURA: "Factura de venta",
    TIPO_NOTA_CREDITO: "Nota crédito",
    TIPO_NOTA_DEBITO: "Nota débito",
    TIPO_DOCUMENTO_SOPORTE: "Documento soporte",
    TIPO_NOMINA: "Nómina",
    TIPO_NOMINA_ANULACION: "Anulación de nómina",
    TIPO_EVENTO: "Evento factura recibida",
}


def eventos_cobrables() -> tuple:
    # Los leidos de la DIAN (origen "dian") no los transmitio IngeFact: no cuentan.
    return (
        EventoReceptor.origen == ORIGEN_INGEFACT,
        EventoReceptor.legal_status.in_(ESTADOS_EVENTO_ACEPTADO),
    )


def _documentos(modelo, tipo: str, estados: tuple, codigo, inicio, fin) -> Select:
    """Facturas, notas, documentos soporte y nomina: uno por documento,
    fechado cuando se envio a la DIAN. Una factura o nomina anulada sigue
    contando: el documento si se emitio."""
    return select(
        literal(tipo).label("tipo"),
        modelo.empresa_id.label("empresa_id"),
        modelo.fecha_envio.label("fecha"),
        modelo.numero_completo.label("numero"),
        codigo.label("codigo_unico"),
        modelo.estado.label("estado"),
    ).where(modelo.estado.in_(estados), modelo.fecha_envio >= inicio, modelo.fecha_envio <= fin)


def _consultas(inicio: datetime, fin: datetime) -> list[Select]:
    return [
        _documentos(Factura, TIPO_FACTURA, ("aceptada", "anulada"), Factura.cufe, inicio, fin),
        _documentos(NotaCredito, TIPO_NOTA_CREDITO, ("aceptada",), NotaCredito.cude, inicio, fin),
        _documentos(NotaDebito, TIPO_NOTA_DEBITO, ("aceptada",), NotaDebito.cude, inicio, fin),
        # Documento Soporte guarda el estado en masculino.
        _documentos(DocumentoSoporte, TIPO_DOCUMENTO_SOPORTE, ("aceptado",), DocumentoSoporte.cuds, inicio, fin),
        _documentos(Nomina, TIPO_NOMINA, ("aceptada", "anulada"), Nomina.cune, inicio, fin),
        # La anulacion de una nomina (nota de eliminacion) es otro documento
        # ante la DIAN, fechado cuando se anulo.
        select(
            literal(TIPO_NOMINA_ANULACION).label("tipo"),
            Nomina.empresa_id.label("empresa_id"),
            Nomina.fecha_anulacion.label("fecha"),
            Nomina.numero_completo_anulacion.label("numero"),
            Nomina.cune_anulacion.label("codigo_unico"),
            Nomina.estado.label("estado"),
        ).where(Nomina.estado == "anulada", Nomina.fecha_anulacion >= inicio, Nomina.fecha_anulacion <= fin),
        # Los eventos no tienen empresa_id propio: cuelgan de la factura recibida.
        select(
            literal(TIPO_EVENTO).label("tipo"),
            FacturaRecibida.empresa_id.label("empresa_id"),
            EventoReceptor.creado.label("fecha"),
            (
                cast(EventoReceptor.tipo, String)
                + literal(" · ")
                + func.coalesce(FacturaRecibida.numero_documento_proveedor, EventoReceptor.numero)
            ).label("numero"),
            EventoReceptor.cude.label("codigo_unico"),
            EventoReceptor.legal_status.label("estado"),
        )
        .join(FacturaRecibida, FacturaRecibida.id == EventoReceptor.factura_recibida_id)
        .where(*eventos_cobrables(), EventoReceptor.creado >= inicio, EventoReceptor.creado <= fin),
    ]


def documentos_alegra(inicio: datetime, fin: datetime):
    """Subconsulta con una fila por documento cobrado entre `inicio` y `fin`
    (ambos incluidos): tipo, empresa_id, fecha, numero, codigo_unico, estado."""
    return union_all(*_consultas(inicio, fin)).subquery("documentos_alegra")


def contar(db: Session, inicio: datetime, fin: datetime) -> int:
    docs = documentos_alegra(inicio, fin)
    return db.execute(select(func.count()).select_from(docs)).scalar_one()


def contar_por_tipo(db: Session, inicio: datetime, fin: datetime) -> dict[str, int]:
    docs = documentos_alegra(inicio, fin)
    filas = db.execute(select(docs.c.tipo, func.count()).group_by(docs.c.tipo)).all()
    conteo = {tipo: 0 for tipo in TIPOS_DOCUMENTO_ALEGRA}
    conteo.update({tipo: total for tipo, total in filas})
    return conteo


def contar_por_empresa(db: Session, inicio: datetime, fin: datetime) -> list[dict]:
    """Totales por empresa (y por tipo dentro de cada una), de mayor a menor."""
    docs = documentos_alegra(inicio, fin)
    filas = db.execute(
        select(Empresa.id, Empresa.razon_social, Empresa.numero_identificacion, docs.c.tipo, func.count())
        .select_from(docs)
        .join(Empresa, Empresa.id == docs.c.empresa_id)
        .group_by(Empresa.id, Empresa.razon_social, Empresa.numero_identificacion, docs.c.tipo)
    ).all()
    por_empresa: dict = {}
    for empresa_id, razon_social, nit, tipo, total in filas:
        item = por_empresa.setdefault(
            empresa_id,
            {
                "empresa_id": str(empresa_id),
                "razon_social": razon_social,
                "nit": nit,
                "total": 0,
                "por_tipo": {t: 0 for t in TIPOS_DOCUMENTO_ALEGRA},
            },
        )
        item["por_tipo"][tipo] = total
        item["total"] += total
    return sorted(por_empresa.values(), key=lambda i: (-i["total"], i["razon_social"]))


def listar(db: Session, inicio: datetime, fin: datetime) -> list[dict]:
    """Cada documento cobrado, en orden de envio, con la empresa que lo emitio."""
    docs = documentos_alegra(inicio, fin)
    orden_tipo = case({t: i for i, t in enumerate(TIPOS_DOCUMENTO_ALEGRA)}, value=docs.c.tipo)
    filas = db.execute(
        select(docs, Empresa.razon_social, Empresa.numero_identificacion)
        .join(Empresa, Empresa.id == docs.c.empresa_id)
        .order_by(docs.c.fecha, orden_tipo, docs.c.numero)
    ).all()
    return [
        {
            "tipo": fila.tipo,
            "empresa_id": str(fila.empresa_id),
            "razon_social": fila.razon_social,
            "nit": fila.numero_identificacion,
            "fecha": fila.fecha,
            "numero": fila.numero,
            "codigo_unico": fila.codigo_unico,
            "estado": fila.estado,
        }
        for fila in filas
    ]
