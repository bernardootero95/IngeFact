import uuid
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from src.application.credito_facturas import controla_credito, formatear_pesos
from src.application.saldos_credito import Resumen, SaldosCredito
from src.application.suscripcion_service import verificar_plan_vigente
from src.core.tiempo import ahora_colombia, hoy_colombia
from src.domain.credito import (
    CERO,
    IDENTIFICACION_CONSUMIDOR_FINAL,
    AbonoRequest,
    AbonoResponse,
    AnularAbonoRequest,
    AplicacionResponse,
    AutorizarCreditoRequest,
    CreditoClienteResponse,
    CreditoDetalleResponse,
    CreditosResponse,
    CuentaResponse,
)
from src.domain.medio_pago import MEDIOS_PAGO
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import Abono, AbonoAplicacion, Cliente, CuentaCobrar, Factura, Venta

POR_PAGINA = 50
MAX_ABONOS = 100


def _credito(cliente: Cliente, resumen: Resumen) -> dict:
    return {
        "cliente_id": cliente.id,
        "nombre": cliente.nombre,
        "identificacion": cliente.numero_identificacion,
        "activo": cliente.credito_activo,
        "cupo": cliente.credito_cupo,
        "plazo_dias": cliente.credito_plazo_dias,
        "saldo": resumen.saldo,
        "vencido": resumen.vencido,
        "disponible": max(cliente.credito_cupo - resumen.saldo, CERO) if cliente.credito_activo else None,
        "a_favor": resumen.a_favor,
        "proximo_vencimiento": resumen.proximo_vencimiento,
    }


class CreditoService:
    """Creditos de los clientes de una empresa con Punto de venta. Sirve igual
    para lo que se vende en la caja y en la oficina."""

    def __init__(self, db: Session):
        self.db = db
        self.saldos = SaldosCredito(db)

    # --- Consulta ------------------------------------------------------------

    def listar(
        self, empresa_id: uuid.UUID, *, search: str | None = None, filtro: str = "todos", pagina: int = 1
    ) -> CreditosResponse:
        s = self.saldos.por_cliente(empresa_id)
        saldo, vencido = func.coalesce(s.c.saldo, 0), func.coalesce(s.c.vencido, 0)
        base = select(Cliente).outerjoin(s, s.c.cliente_id == Cliente.id)
        condiciones = [Cliente.empresa_id == empresa_id, Cliente.eliminado.is_(None)]
        totales = self.db.execute(
            base.with_only_columns(func.coalesce(func.sum(saldo), 0), func.coalesce(func.sum(vencido), 0)).where(
                *condiciones
            )
        ).one()
        condiciones.append(
            {"deben": saldo > 0, "vencidos": vencido > 0}.get(
                filtro, or_(Cliente.credito_activo, saldo > 0, func.coalesce(s.c.a_favor, 0) > 0)
            )
        )
        if search and search.strip():
            texto = f"%{search.strip()}%"
            condiciones.append(or_(Cliente.nombre.ilike(texto), Cliente.numero_identificacion.ilike(texto)))
        total = self.db.execute(base.with_only_columns(func.count()).where(*condiciones)).scalar_one()
        filas = self.db.execute(
            base.add_columns(saldo, vencido, func.coalesce(s.c.a_favor, 0), s.c.proximo_vencimiento)
            .where(*condiciones)
            .order_by(vencido.desc(), saldo.desc(), Cliente.nombre, Cliente.id)
            .offset((pagina - 1) * POR_PAGINA)
            .limit(POR_PAGINA)
        ).all()
        return CreditosResponse(
            items=[CreditoClienteResponse(**_credito(cliente, Resumen(*resto))) for cliente, *resto in filas],
            total=total, pagina=pagina, por_pagina=POR_PAGINA, saldo=totales[0], vencido=totales[1],
        )

    def detalle(self, empresa_id: uuid.UUID, cliente_id: uuid.UUID) -> CreditoDetalleResponse:
        cliente = self._cliente(empresa_id, cliente_id)
        hoy = hoy_colombia()
        cuentas = [
            CuentaResponse(
                id=c.id, factura_id=c.factura_id, venta_id=c.venta_id, numero=c.numero, fecha=c.fecha, vencimiento=c.vencimiento,
                valor=c.valor, abonado=c.abonado, saldo=c.saldo, dias_vencida=max((hoy - c.vencimiento).days, 0),
            )
            for c in self.saldos.cuentas(empresa_id, cliente_id, solo_pendientes=True)
        ]
        return CreditoDetalleResponse(
            **_credito(cliente, self.saldos.de_cliente(empresa_id, cliente_id)),
            cuentas=cuentas,
            abonos=self._abonos(empresa_id, cliente_id),
        )

    def _abonos(self, empresa_id: uuid.UUID, cliente_id: uuid.UUID) -> list[AbonoResponse]:
        abonos = self.db.execute(
            select(Abono)
            .where(Abono.empresa_id == empresa_id, Abono.cliente_id == cliente_id)
            .options(selectinload(Abono.aplicaciones), selectinload(Abono.usuario))
            .order_by(Abono.creado.desc(), Abono.id)
            .limit(MAX_ABONOS)
        ).scalars().all()
        numeros = dict(
            self.db.execute(
                select(CuentaCobrar.id, func.coalesce(Factura.numero_completo, Venta.numero))
                .outerjoin(Factura, Factura.id == CuentaCobrar.factura_id)
                .outerjoin(Venta, Venta.id == CuentaCobrar.venta_id)
                .where(CuentaCobrar.id.in_([x.cuenta_id for a in abonos for x in a.aplicaciones]))
            ).all()
        )
        return [
            AbonoResponse(
                id=a.id, fecha=a.fecha, creado=a.creado, valor=a.valor, medio=a.medio,
                medio_nombre=MEDIOS_PAGO[a.medio].nombre, nota=a.nota, usuario=a.usuario.nombre if a.usuario else None,
                aplicaciones=[AplicacionResponse(numero=numeros.get(x.cuenta_id), valor=x.valor) for x in a.aplicaciones],
                anulado=a.anulado, motivo_anulacion=a.motivo_anulacion,
            )
            for a in abonos
        ]

    # --- Cambios -------------------------------------------------------------

    def _verificar_cambios(self, empresa_id: uuid.UUID) -> None:
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        if not controla_credito(self.db, empresa_id):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "El control de crédito está apagado. Actívalo en Configuración, Punto de venta.",
            )

    def autorizar(
        self, empresa_id: uuid.UUID, cliente_id: uuid.UUID, data: AutorizarCreditoRequest
    ) -> CreditoDetalleResponse:
        self._verificar_cambios(empresa_id)
        cliente = self._cliente(empresa_id, cliente_id, bloquear=True)
        if data.activo and cliente.numero_identificacion == IDENTIFICACION_CONSUMIDOR_FINAL:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "A consumidor final no se le vende a crédito: registra al cliente con su documento."
            )
        cliente.credito_activo = data.activo
        # Al quitarlo se conservan, por si se vuelve a autorizar.
        if data.activo:
            cliente.credito_cupo = data.cupo
            cliente.credito_plazo_dias = data.plazo_dias
        self.db.commit()
        return self.detalle(empresa_id, cliente_id)

    def abonar(
        self, empresa_id: uuid.UUID, cliente_id: uuid.UUID, data: AbonoRequest, usuario_id: uuid.UUID
    ) -> CreditoDetalleResponse:
        self._verificar_cambios(empresa_id)
        # Un abono a la vez por cliente: dos juntos podrian pagar lo mismo.
        self._cliente(empresa_id, cliente_id, bloquear=True)
        existente = self.db.get(Abono, data.id)
        if existente is not None:
            if (existente.empresa_id, existente.cliente_id) != (empresa_id, cliente_id):
                raise HTTPException(status.HTTP_409_CONFLICT, "No se pudo registrar el abono. Inténtalo de nuevo.")
            return self.detalle(empresa_id, cliente_id)
        aplicaciones = self._repartir(empresa_id, cliente_id, data.valor)
        abono = Abono(
            empresa_id=empresa_id, cliente_id=cliente_id, usuario_id=usuario_id,
            **data.model_dump() | {"valor": sum(a.valor for a in aplicaciones)}, aplicaciones=aplicaciones,
        )
        self.db.add(abono)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise HTTPException(status.HTTP_409_CONFLICT, "No se pudo registrar el abono. Inténtalo de nuevo.") from exc
        return self.detalle(empresa_id, cliente_id)

    def _repartir(self, empresa_id: uuid.UUID, cliente_id: uuid.UUID, valor: Decimal) -> list[AbonoAplicacion]:
        cuentas = self.saldos.cuentas(empresa_id, cliente_id, solo_pendientes=True)
        deuda = sum((c.saldo for c in cuentas), CERO)
        # El IVA deja centavos: quien debe 23.999,99 paga 24.000 y queda a paz y salvo.
        if valor >= deuda + 1 or not deuda:
            mensaje = f"El abono supera lo que debe: {formatear_pesos(deuda)}." if deuda else "Este cliente no te debe nada."
            raise HTTPException(status.HTTP_409_CONFLICT, mensaje)
        aplicaciones = []
        for cuenta in cuentas:
            parte = min(valor, cuenta.saldo)
            if parte <= 0:
                break
            aplicaciones.append(AbonoAplicacion(cuenta_id=cuenta.id, valor=parte))
            valor -= parte
        return aplicaciones

    def anular_abono(
        self, empresa_id: uuid.UUID, abono_id: uuid.UUID, data: AnularAbonoRequest
    ) -> CreditoDetalleResponse:
        self._verificar_cambios(empresa_id)
        abono = self.db.execute(
            select(Abono).where(Abono.id == abono_id, Abono.empresa_id == empresa_id).with_for_update()
        ).scalar_one_or_none()
        if abono is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Abono no encontrado.")
        if abono.anulado:
            raise HTTPException(status.HTTP_409_CONFLICT, "Ese abono ya está anulado.")
        abono.anulado = ahora_colombia()
        abono.motivo_anulacion = data.motivo
        self.db.commit()
        return self.detalle(empresa_id, abono.cliente_id)

    def _cliente(self, empresa_id: uuid.UUID, cliente_id: uuid.UUID, *, bloquear: bool = False) -> Cliente:
        query = select(Cliente).where(
            Cliente.id == cliente_id, Cliente.empresa_id == empresa_id, Cliente.eliminado.is_(None)
        )
        if bloquear:
            query = query.with_for_update(key_share=True).execution_options(populate_existing=True)
        cliente = self.db.execute(query).scalar_one_or_none()
        if cliente is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Cliente no encontrado.")
        return cliente
