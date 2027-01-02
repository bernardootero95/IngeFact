import logging
from datetime import datetime, time

from fastapi import HTTPException, status
from sqlalchemy import false, func, select
from sqlalchemy.orm import Session

from src.application import documentos_alegra
from src.application.conteo_punto_venta import mes_actual, saldo_bolsas, ventana_del_mes
from src.core.email_client import EmailClient, EmailSendError
from src.core.email_templates import plantilla_alerta_cuota, plantilla_alerta_cuota_punto_venta
from src.core.tiempo import ZONA_HORARIA_COLOMBIA, hoy_colombia
from src.domain.producto_suscripcion import PRODUCTO_DOCUMENTOS, PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import (
    DocumentoSoporte,
    Empresa,
    EventoReceptor,
    Factura,
    FacturaRecibida,
    Nomina,
    NotaCredito,
    NotaDebito,
    Suscripcion,
    UsuarioEmpresa,
)

logger = logging.getLogger(__name__)

UMBRAL_ALERTA_CUOTA = 0.9
# El cupo de Punto de venta es de un mes: se avisa antes para que alcance el
# tiempo de comprar una bolsa.
UMBRAL_ALERTA_CUOTA_PUNTO_VENTA = 0.8


def producto_de_factura(factura: Factura) -> str:
    """Cupo que gasta la factura (y sus notas): el de Punto de venta si se
    hizo en una caja, el de Documentos si se hizo desde la oficina."""
    return PRODUCTO_PUNTO_VENTA if factura.caja_id is not None else PRODUCTO_DOCUMENTOS


def periodo_de_conteo(suscripcion: Suscripcion) -> tuple[datetime, datetime]:
    """Instantes entre los que se cuenta el consumo del plan (ver
    contar_documentos_usados para el porque de la zona horaria). El de Punto
    de venta es el mes en curso."""
    if suscripcion.producto == PRODUCTO_PUNTO_VENTA:
        return ventana_del_mes(suscripcion)
    inicio = suscripcion.inicio_conteo or datetime.combine(
        suscripcion.fecha_inicio, time.min, tzinfo=ZONA_HORARIA_COLOMBIA
    )
    fin = datetime.combine(suscripcion.fecha_fin, time.max, tzinfo=ZONA_HORARIA_COLOMBIA)
    return inicio, fin


def contar_documentos_usados(db: Session, suscripcion: Suscripcion, hasta: datetime | None = None) -> int:
    """Cuenta Facturas + Notas Credito + Notas Debito + Documentos Soporte +
    comprobantes de Nomina + eventos del receptor (RADIAN) aceptados por la
    DIAN dentro del periodo de la suscripcion (todo lo que se transmite a la
    DIAN consume cupo, decision de negocio del 2026-09-24 -- la landing lo
    publica asi) -- reemplaza la lectura de
    Suscripcion.documentos_usados, que nunca se incrementa en ningun lado
    del codigo (columna legacy, ver el modelo). Una Factura 'anulada' sigue
    contando: el documento si se emitio y consumio un cupo, la Nota Credito
    que la anulo es un documento aparte que tambien cuenta.

    fecha_inicio/fecha_fin son fechas de calendario en Colombia (las fija
    el admin en /admin/companies), no UTC -- anclarlas a medianoche/fin de
    dia UTC directamente corta las ultimas ~5 horas del ultimo dia del
    periodo (hallazgo real: un documento enviado entre las 7pm y la
    medianoche hora Colombia del dia de fecha_fin quedaba fuera del
    conteo). Se combinan en America/Bogota; la comparacion contra
    fecha_envio (datetime aware en UTC) es correcta sin importar la zona. Tras una renovacion se cuenta desde su
    hora exacta (inicio_conteo): lo enviado antes ese mismo dia ya se
    desconto del paquete anterior."""
    inicio, fin = periodo_de_conteo(suscripcion)
    if hasta is not None:
        # Corte opcional: documentos usados hasta un instante (ej. al 1ro de
        # mes, para saber el cupo con el que arranco el mes).
        fin = min(fin, hasta)
    return contar_documentos_aceptados(
        db, inicio, fin, empresa_id=suscripcion.empresa_id, producto=suscripcion.producto
    )


def contar_documentos_aceptados(
    db: Session, inicio: datetime, fin: datetime, empresa_id=None, producto: str | None = None
) -> int:
    """Documentos que se le cobran al tenant entre `inicio` y `fin` (ver
    contar_documentos_usados para que cuenta y por que). Sin `empresa_id`
    cuenta los de toda la plataforma y sin `producto` los de ambos. Punto de
    venta solo emite facturas y sus notas. Los eventos del receptor se cobran por
    factura recibida, no por evento (decision de negocio 2026-10-31); lo que
    cobra Alegra va en contar_documentos_alegra."""
    total = _contar_facturas_y_notas(db, inicio, fin, empresa_id, producto)
    if producto == PRODUCTO_PUNTO_VENTA:
        return total
    return (
        total
        + _contar_soporte_y_nomina(db, inicio, fin, empresa_id)
        + _contar_facturas_recibidas_cobradas(db, inicio, fin, empresa_id)
    )


def contar_documentos_alegra(db: Session, inicio: datetime, fin: datetime) -> int:
    """Documentos de toda la plataforma que Alegra le factura a IngeFact
    entre `inicio` y `fin`: los mismos del cobro al tenant, salvo que Alegra
    cuenta CADA evento del receptor aceptado. Base del costo de Alegra. La
    definicion vive en documentos_alegra (la comparte la conciliacion)."""
    return documentos_alegra.contar(db, inicio, fin)


def _filtro_empresa(columna, empresa_id) -> tuple:
    return (columna == empresa_id,) if empresa_id is not None else ()


def _eventos_cobrables() -> tuple:
    return documentos_alegra.eventos_cobrables()


def _filtro_origen(modelo, producto: str | None) -> tuple:
    """Condicion que deja solo los documentos de un producto. Las notas van
    con el de su factura."""
    if producto is None:
        return ()
    if modelo not in (Factura, NotaCredito, NotaDebito):
        return () if producto == PRODUCTO_DOCUMENTOS else (false(),)
    de_caja = Factura.caja_id.is_not(None) if producto == PRODUCTO_PUNTO_VENTA else Factura.caja_id.is_(None)
    return (de_caja,) if modelo is Factura else (modelo.factura.has(de_caja),)


def _contar(db: Session, modelo, estados: tuple[str, ...], inicio, fin, empresa_id, producto: str | None = None) -> int:
    return db.execute(
        select(func.count())
        .select_from(modelo)
        .where(
            *_filtro_empresa(modelo.empresa_id, empresa_id),
            *_filtro_origen(modelo, producto),
            modelo.estado.in_(estados),
            modelo.fecha_envio >= inicio,
            modelo.fecha_envio <= fin,
        )
    ).scalar_one()


def _contar_facturas_y_notas(db: Session, inicio, fin, empresa_id=None, producto: str | None = None) -> int:
    return sum(
        _contar(db, modelo, estados, inicio, fin, empresa_id, producto)
        for modelo, estados in (
            (Factura, ("aceptada", "anulada")),
            (NotaCredito, ("aceptada",)),
            (NotaDebito, ("aceptada",)),
        )
    )


def _contar_soporte_y_nomina(db: Session, inicio: datetime, fin: datetime, empresa_id=None) -> int:
    # Nomina anulada cuenta igual que Factura anulada (el comprobante si se
    # emitio). Documento Soporte usa el estado en masculino ("aceptado").
    total = _contar(db, DocumentoSoporte, ("aceptado",), inicio, fin, empresa_id)
    total += _contar(db, Nomina, ("aceptada", "anulada"), inicio, fin, empresa_id)

    # La anulacion de una nomina (nota de eliminacion) es un documento aparte
    # ante la DIAN y descuenta el suyo, ademas del comprobante original.
    total += db.execute(
        select(func.count())
        .select_from(Nomina)
        .where(
            *_filtro_empresa(Nomina.empresa_id, empresa_id),
            Nomina.estado == "anulada",
            Nomina.fecha_anulacion >= inicio,
            Nomina.fecha_anulacion <= fin,
        )
    ).scalar_one()
    return total


def _contar_facturas_recibidas_cobradas(db: Session, inicio: datetime, fin: datetime, empresa_id=None) -> int:
    """Facturas recibidas cuyo PRIMER evento aceptado de IngeFact cae entre
    `inicio` y `fin`: cada una se cobra una sola vez en toda su vida (ver
    factura_recibida_cobrada). Los eventos no tienen empresa_id propio:
    cuelgan de la FacturaRecibida."""
    primer_evento = (
        select(EventoReceptor.factura_recibida_id, func.min(EventoReceptor.creado).label("creado"))
        .where(*_eventos_cobrables())
        .group_by(EventoReceptor.factura_recibida_id)
        .subquery()
    )
    return db.execute(
        select(func.count())
        .select_from(primer_evento)
        .join(FacturaRecibida, primer_evento.c.factura_recibida_id == FacturaRecibida.id)
        .where(
            *_filtro_empresa(FacturaRecibida.empresa_id, empresa_id),
            primer_evento.c.creado >= inicio,
            primer_evento.c.creado <= fin,
        )
    ).scalar_one()


MENSAJE_SIN_SUSCRIPCION = "Esta empresa no tiene una suscripcion activa."
MENSAJE_SIN_PUNTO_VENTA = "Tu empresa no tiene un plan de Punto de venta."


def _mensaje_sin_plan(producto: str) -> str:
    return MENSAJE_SIN_PUNTO_VENTA if producto == PRODUCTO_PUNTO_VENTA else MENSAJE_SIN_SUSCRIPCION


def obtener_suscripciones_activas(db: Session, empresa_id) -> list[Suscripcion]:
    return list(
        db.execute(
            select(Suscripcion)
            .where(Suscripcion.empresa_id == empresa_id, Suscripcion.estado == "activa")
            .order_by(Suscripcion.producto)
        ).scalars()
    )


def obtener_suscripcion_activa(db: Session, empresa_id, producto: str = PRODUCTO_DOCUMENTOS) -> Suscripcion | None:
    return db.execute(
        select(Suscripcion).where(
            Suscripcion.empresa_id == empresa_id,
            Suscripcion.producto == producto,
            Suscripcion.estado == "activa",
        )
    ).scalar_one_or_none()


def motivo_plan_no_vigente(db: Session, empresa_id, producto: str = PRODUCTO_DOCUMENTOS) -> str | None:
    """None si la empresa tiene una suscripcion activa y sin vencer; si no,
    el motivo. Un plan vencido bloquea todo envio a la DIAN aunque el
    documento no descuente cupo (decision de negocio 2026-10-31): antes,
    pasada fecha_fin, el conteo dejaba de sumar y el plan nunca se agotaba."""
    suscripcion = obtener_suscripcion_activa(db, empresa_id, producto)
    if suscripcion is None:
        return _mensaje_sin_plan(producto)
    if suscripcion.fecha_fin < hoy_colombia():
        plan = "plan de Punto de venta" if producto == PRODUCTO_PUNTO_VENTA else "plan"
        return (
            f"Tu {plan} venció el {suscripcion.fecha_fin:%d/%m/%Y}. "
            "Renuévalo para seguir enviando documentos a la DIAN."
        )
    return None


def mensaje_plan_vencido(db: Session, empresa_id) -> str | None:
    """Motivo del bloqueo si todos los planes de la empresa ya vencieron;
    None si alguno sigue vigente o si no tiene ninguno (una empresa sin plan
    no queda en modo restringido: aun no ha comprado nada)."""
    vencimientos = [s.fecha_fin for s in obtener_suscripciones_activas(db, empresa_id)]
    if not vencimientos or max(vencimientos) >= hoy_colombia():
        return None
    return (
        f"Tu plan venció el {max(vencimientos):%d/%m/%Y}. Solo puedes consultar tu estado y descargar tu "
        "información hasta que adquieras un nuevo paquete."
    )


def verificar_plan_vigente(db: Session, empresa_id, producto: str = PRODUCTO_DOCUMENTOS) -> None:
    """Para envios que no descuentan cupo (eventos sobre una factura
    recibida ya cobrada): solo exige el plan vigente."""
    motivo = motivo_plan_no_vigente(db, empresa_id, producto)
    if motivo:
        raise HTTPException(status.HTTP_409_CONFLICT, motivo)


def verificar_cupo_disponible(db: Session, empresa_id, producto: str = PRODUCTO_DOCUMENTOS) -> None:
    """Bloquea CUALQUIER transmision a la DIAN (facturas, notas credito y
    debito, anulaciones, documentos soporte, nomina y su anulacion, eventos
    del receptor) si la empresa no tiene un plan vigente o ya agoto su
    cupo. Decision de negocio del 2026-09-24: sin documentos disponibles no
    se envia nada a la DIAN."""
    verificar_plan_vigente(db, empresa_id, producto)
    if _cupo_para_enviar(db, empresa_id, producto) == 0:
        raise HTTPException(status.HTTP_409_CONFLICT, mensaje_cupo_agotado(db, empresa_id, producto))


def mensaje_cupo_agotado(db: Session, empresa_id, producto: str) -> str:
    if producto != PRODUCTO_PUNTO_VENTA:
        return "Se agoto el cupo de documentos del plan actual."
    suscripcion = obtener_suscripcion_activa(db, empresa_id, producto)
    _, renueva = mes_actual(suscripcion)
    salida = "Compra una bolsa de documentos o pásate a un plan mayor para seguir vendiendo"
    if renueva <= suscripcion.fecha_fin:
        return f"Se agotó el cupo de Punto de venta de este mes; se renueva el {renueva:%d/%m/%Y}. {salida}."
    return f"Se agotó el cupo de Punto de venta de este mes. {salida}."


# Estado de cada documento ya transmitido que aun espera la respuesta de la
# DIAN (ver aplicar_estado_legal y la reconciliacion).
_ESTADOS_EN_VUELO = (
    (Factura, "enviada"),
    # Vendida en la caja, aun sin transmitir: su cupo ya esta apartado.
    (Factura, "pendiente"),
    (NotaCredito, "enviada"),
    (NotaDebito, "enviada"),
    (DocumentoSoporte, "enviado"),
    (Nomina, "enviada"),
)


def documentos_en_vuelo(db: Session, empresa_id, producto: str = PRODUCTO_DOCUMENTOS) -> int:
    """Documentos ya transmitidos sin respuesta de la DIAN. No se cobran
    (pueden terminar rechazados), pero si reservan cupo: sin esto, mientras
    la DIAN tarda se podia seguir enviando por encima del plan."""
    return sum(
        db.execute(
            select(func.count()).select_from(modelo).where(
                modelo.empresa_id == empresa_id,
                *_filtro_origen(modelo, producto),
                modelo.estado == estado,
                modelo.eliminado.is_(None),
            )
        ).scalar_one()
        for modelo, estado in _ESTADOS_EN_VUELO
    )


def _cupo_para_enviar(db: Session, empresa_id, producto: str = PRODUCTO_DOCUMENTOS) -> int | None:
    """Cupo que queda para un envio nuevo: lo disponible menos lo que ya se
    transmitio y espera respuesta. La serializacion por empresa
    (envio_exclusivo) garantiza que esta lectura no la comparten dos envios.

    Los en vuelo se cuentan ANTES que los usados: un webhook o la
    reconciliacion pueden pasar un documento de enviada a aceptada entre las
    dos lecturas. En este orden ese documento cuenta dos veces (se niega un
    envio que si cabia, una sola vez); en el orden inverso no contaba en
    ninguna y se regalaba un documento por encima del plan (run-2)."""
    en_vuelo = documentos_en_vuelo(db, empresa_id, producto)
    disponibles = documentos_disponibles(db, empresa_id, producto)
    if disponibles is None:
        return None
    return max(disponibles - en_vuelo, 0)


def documentos_disponibles(db: Session, empresa_id, producto: str = PRODUCTO_DOCUMENTOS) -> int | None:
    """Documentos que le quedan a la suscripcion activa (en Punto de venta,
    los del mes mas los de sus bolsas); None si no hay una."""
    suscripcion = obtener_suscripcion_activa(db, empresa_id, producto)
    if suscripcion is None:
        return None
    del_plan = max(suscripcion.max_documentos - contar_documentos_usados(db, suscripcion), 0)
    return del_plan + (saldo_bolsas(db, suscripcion) if producto == PRODUCTO_PUNTO_VENTA else 0)


def mensaje_cupo_insuficiente(disponibles: int | None, necesarios: int) -> str | None:
    """None si el cupo alcanza para `necesarios` envios; si no, el motivo."""
    if disponibles is None:
        return MENSAJE_SIN_SUSCRIPCION
    if necesarios > disponibles:
        return f"No tienes documentos suficientes: necesitas {necesarios} y tienes {disponibles} disponibles."
    return None


def verificar_cupo_para(db: Session, empresa_id, cantidad: int) -> None:
    """Como verificar_cupo_disponible, pero para un lote: exige plan vigente
    y cupo para los `cantidad` envios que descuentan antes de transmitir el
    primero (con `cantidad` 0 solo exige el plan vigente)."""
    verificar_plan_vigente(db, empresa_id)
    motivo = mensaje_cupo_insuficiente(_cupo_para_enviar(db, empresa_id), cantidad)
    if motivo:
        raise HTTPException(status.HTTP_409_CONFLICT, motivo)


def _ya_se_aviso(suscripcion: Suscripcion) -> bool:
    if suscripcion.producto == PRODUCTO_PUNTO_VENTA:
        return suscripcion.alerta_cuota_mes == mes_actual(suscripcion)[0]
    return suscripcion.alerta_cuota_enviada


def umbral_alerta(suscripcion: Suscripcion) -> float:
    return (
        UMBRAL_ALERTA_CUOTA_PUNTO_VENTA if suscripcion.producto == PRODUCTO_PUNTO_VENTA else UMBRAL_ALERTA_CUOTA
    )


def revisar_alerta_cuota_por_empresa(
    db: Session, empresa_id, email_client: EmailClient | None = None
) -> None:
    """Best-effort: revisa si alguno de los planes de la empresa cruzo el
    umbral de su cupo (90 % en Documentos, 80 % del mes en Punto de venta) y,
    si es la primera vez, avisa por correo. Se llama desde los mismos puntos
    que notifican la aceptacion de un documento
    (Factura/NotaCredito/NotaDebito/DocumentoSoporte/Nomina/eventos del
    receptor) -- nunca debe romper ese flujo."""
    for suscripcion in obtener_suscripciones_activas(db, empresa_id):
        if not _ya_se_aviso(suscripcion):
            _avisar_si_cruza_umbral(db, suscripcion, email_client)


def _avisar_si_cruza_umbral(db: Session, suscripcion: Suscripcion, email_client: EmailClient | None) -> None:
    usados = contar_documentos_usados(db, suscripcion)
    if usados < umbral_alerta(suscripcion) * suscripcion.max_documentos:
        return

    empresa = db.get(Empresa, suscripcion.empresa_id)
    usuario = db.execute(
        select(UsuarioEmpresa).where(UsuarioEmpresa.empresa_id == suscripcion.empresa_id)
    ).scalars().first()
    destinatario = usuario.email if usuario else empresa.correo_electronico
    if not destinatario:
        return

    if suscripcion.producto == PRODUCTO_PUNTO_VENTA:
        subject, html = plantilla_alerta_cuota_punto_venta(
            empresa.razon_social, usados, suscripcion.max_documentos, mes_actual(suscripcion)[1]
        )
    else:
        subject, html = plantilla_alerta_cuota(empresa.razon_social, usados, suscripcion.max_documentos)
    try:
        (email_client or EmailClient()).send(to=destinatario, subject=subject, html=html)
    except EmailSendError as exc:
        # No se marca como avisada -- se reintenta con el proximo documento
        # aceptado en vez de perder el aviso para siempre.
        logger.error("No se pudo enviar el aviso de cuota a %s: %s", destinatario, exc)
        return

    if suscripcion.producto == PRODUCTO_PUNTO_VENTA:
        suscripcion.alerta_cuota_mes = mes_actual(suscripcion)[0]
    else:
        suscripcion.alerta_cuota_enviada = True
    db.add(suscripcion)
    db.commit()


def revisar_alerta_cuota_sin_romper(db: Session, empresa_id) -> None:
    """Igual que revisar_alerta_cuota_por_empresa pero tragando cualquier
    error: el documento ya quedo aceptado ante la DIAN, un fallo al revisar
    la cuota no debe convertirse en un error para el usuario."""
    try:
        revisar_alerta_cuota_por_empresa(db, empresa_id)
    except Exception as exc:  # noqa: BLE001 -- best-effort, ver docstring.
        logger.error("No se pudo revisar la cuota de documentos de la empresa %s: %s", empresa_id, exc)
