import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.application.caja_service import CajaService
from src.application.catalogo_punto_venta_service import CatalogoPuntoVentaService
from src.application.conteo_punto_venta import liquidar_bolsas, mes_actual, saldo_bolsas
from src.application.historial_empresa_service import (
    BOLSA_VENDIDA,
    PLAN_AMPLIADO,
    PLAN_CORREGIDO,
    PLAN_NUEVO,
    PLAN_RENOVADO,
    HistorialEmpresaService,
    foto_del_plan,
)
from src.application.suscripcion_service import contar_documentos_usados, obtener_suscripcion_activa
from src.core.dependencies import CurrentAdmin
from src.core.tiempo import hoy_colombia
from src.domain.empresa import SuscripcionPuntoVentaResponse, TipoCambioPlan
from src.domain.estado_plan import calcular_estado_plan
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.domain.punto_venta import PlanPuntoVentaEmpresaRequest, VenderBolsaRequest
from src.infrastructure.db.models import BolsaEmpresa, Empresa, PlanPuntoVenta, Suscripcion, VentaPaquete

ACCIONES = {
    None: PLAN_NUEVO,
    TipoCambioPlan.RENOVACION: PLAN_RENOVADO,
    TipoCambioPlan.AMPLIACION: PLAN_AMPLIADO,
    TipoCambioPlan.CORRECCION: PLAN_CORREGIDO,
}


def respuesta_punto_venta(db: Session, suscripcion: Suscripcion) -> SuscripcionPuntoVentaResponse:
    hoy = hoy_colombia()
    usados = contar_documentos_usados(db, suscripcion)
    bolsas = saldo_bolsas(db, suscripcion)
    disponibles = max(suscripcion.max_documentos - usados, 0) + bolsas
    mes_inicio, mes_renueva = mes_actual(suscripcion)
    return SuscripcionPuntoVentaResponse(
        max_documentos=suscripcion.max_documentos,
        documentos_usados=usados,
        fecha_inicio=suscripcion.fecha_inicio,
        fecha_fin=suscripcion.fecha_fin,
        estado=suscripcion.estado,
        # Con bolsas todavia puede vender aunque el mes este agotado.
        estado_plan=calcular_estado_plan(suscripcion.fecha_fin, usados + disponibles, usados, hoy),
        dias_para_vencer=(suscripcion.fecha_fin - hoy).days,
        plan_id=suscripcion.plan_id,
        plan_nombre=suscripcion.plan_nombre,
        max_cajas=suscripcion.max_cajas,
        max_sedes=suscripcion.max_sedes,
        mes_inicio=mes_inicio,
        mes_renueva=mes_renueva if mes_renueva <= suscripcion.fecha_fin else None,
        bolsas_disponibles=bolsas,
        documentos_disponibles=disponibles,
    )


class PuntoVentaAdminService:
    """Lo que el admin hace con el Punto de venta de una empresa. Un cambio
    que es venta devuelve su VentaPaquete, para facturarla."""

    def __init__(self, db: Session):
        self.db = db
        self._historial = HistorialEmpresaService(db)

    def registrar_plan(
        self, empresa_id: uuid.UUID, data: PlanPuntoVentaEmpresaRequest, admin: CurrentAdmin | None = None
    ) -> tuple[Suscripcion, VentaPaquete | None]:
        self._bloquear_empresa(empresa_id)
        plan = CatalogoPuntoVentaService(self.db).obtener_plan(data.plan_id)
        actual = obtener_suscripcion_activa(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        self._validar(actual, plan, data)

        antes = foto_del_plan(actual) if actual else None
        precio = self._precio(actual, plan, data)
        if actual is None:
            actual = Suscripcion(empresa_id=empresa_id, producto=PRODUCTO_PUNTO_VENTA, estado="activa")
            CajaService(self.db).asegurar_principal(empresa_id)
        elif data.tipo is TipoCambioPlan.RENOVACION:
            liquidar_bolsas(self.db, actual, incluir_mes_actual=True)
            ahora = datetime.now(timezone.utc)
            actual.inicio_conteo = ahora
            actual.bolsas_desde = ahora
        else:
            liquidar_bolsas(self.db, actual, incluir_mes_actual=False)

        actual.plan_id = plan.id
        actual.plan_nombre = plan.nombre
        actual.max_documentos = plan.documentos_mes
        actual.max_cajas = plan.max_cajas
        actual.max_sedes = plan.max_sedes
        actual.fecha_inicio = data.fecha_inicio
        actual.fecha_fin = data.fecha_fin
        # Con otro cupo el aviso de "queda poco" puede volver a hacer falta.
        actual.alerta_cuota_mes = None
        self.db.add(actual)

        venta = None
        if data.tipo is not TipoCambioPlan.CORRECCION:
            venta = VentaPaquete(
                empresa_id=empresa_id,
                producto=PRODUCTO_PUNTO_VENTA,
                nombre=plan.nombre,
                max_documentos=plan.documentos_mes,
                precio=precio,
                fecha_inicio=data.fecha_inicio,
                fecha_fin=data.fecha_fin,
            )
            self.db.add(venta)
        despues = foto_del_plan(actual)
        if venta is not None or despues != antes:
            self._historial.registrar(
                empresa_id,
                ACCIONES[data.tipo],
                {
                    "producto": PRODUCTO_PUNTO_VENTA,
                    **despues,
                    "antes": antes,
                    "precio": precio if venta is not None else None,
                },
                admin,
            )
        self.db.commit()
        self.db.refresh(actual)
        return actual, venta

    def vender_bolsa(
        self, empresa_id: uuid.UUID, data: VenderBolsaRequest, admin: CurrentAdmin | None = None
    ) -> tuple[Suscripcion, VentaPaquete]:
        self._bloquear_empresa(empresa_id)
        bolsa = CatalogoPuntoVentaService(self.db).obtener_bolsa(data.bolsa_id)
        if not bolsa.activo:
            raise HTTPException(status.HTTP_409_CONFLICT, "Esa bolsa ya no está a la venta.")
        suscripcion = obtener_suscripcion_activa(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        if suscripcion is None or suscripcion.fecha_fin < hoy_colombia():
            raise HTTPException(
                status.HTTP_409_CONFLICT, "La empresa necesita un plan de Punto de venta vigente para comprar una bolsa."
            )
        precio = data.precio if data.precio is not None else float(bolsa.precio)
        self.db.add(BolsaEmpresa(empresa_id=empresa_id, nombre=bolsa.nombre, cantidad=bolsa.cantidad))
        venta = VentaPaquete(
            empresa_id=empresa_id,
            producto=PRODUCTO_PUNTO_VENTA,
            es_bolsa=True,
            nombre=bolsa.nombre,
            max_documentos=bolsa.cantidad,
            precio=precio,
            fecha_inicio=hoy_colombia(),
            fecha_fin=suscripcion.fecha_fin,
        )
        self.db.add(venta)
        self._historial.registrar(
            empresa_id,
            BOLSA_VENDIDA,
            {
                "producto": PRODUCTO_PUNTO_VENTA,
                "plan": bolsa.nombre,
                "max_documentos": bolsa.cantidad,
                "precio": precio,
            },
            admin,
        )
        self.db.commit()
        self.db.refresh(venta)
        return suscripcion, venta

    def _bloquear_empresa(self, empresa_id: uuid.UUID) -> None:
        """404 si no existe. La bloquea hasta el commit: dos ventas a la vez
        no pueden crear dos planes ni liquidar las bolsas dos veces."""
        if self.db.execute(
            select(Empresa.id).where(Empresa.id == empresa_id).with_for_update()
        ).first() is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Empresa no encontrada.")

    def _precio(
        self, actual: Suscripcion | None, plan: PlanPuntoVenta, data: PlanPuntoVentaEmpresaRequest
    ) -> float:
        """El que escribio el admin o, si no, el del catalogo: al ampliar, la
        diferencia con el plan que ya pago."""
        if data.precio is not None:
            return data.precio
        precio = float(plan.precio_anual)
        if data.tipo is TipoCambioPlan.AMPLIACION and actual is not None and actual.plan_id is not None:
            precio -= float(CatalogoPuntoVentaService(self.db).obtener_plan(actual.plan_id).precio_anual)
        return max(precio, 0.0)

    @staticmethod
    def _validar(actual: Suscripcion | None, plan: PlanPuntoVenta, data: PlanPuntoVentaEmpresaRequest) -> None:
        def rechazar(codigo: int, motivo: str):
            raise HTTPException(codigo, motivo)

        if actual is None and data.tipo is not None:
            rechazar(status.HTTP_409_CONFLICT, "La empresa todavía no tiene un plan de Punto de venta.")
        if actual is not None and data.tipo is None:
            rechazar(status.HTTP_409_CONFLICT, "La empresa ya tiene un plan de Punto de venta: renuévalo o amplíalo.")
        if data.tipo is TipoCambioPlan.CORRECCION:
            return
        if not plan.activo:
            rechazar(status.HTTP_409_CONFLICT, "Ese plan ya no está a la venta.")
        if data.tipo is TipoCambioPlan.RENOVACION and data.fecha_inicio > hoy_colombia():
            rechazar(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "La renovación reemplaza el plan de inmediato: no puede iniciar en una fecha futura.",
            )
        if data.tipo is TipoCambioPlan.AMPLIACION:
            if plan.documentos_mes <= actual.max_documentos:
                rechazar(status.HTTP_422_UNPROCESSABLE_ENTITY, "Para ampliar elige un plan con más documentos al mes.")
            if (data.fecha_inicio, data.fecha_fin) != (actual.fecha_inicio, actual.fecha_fin):
                rechazar(status.HTTP_422_UNPROCESSABLE_ENTITY, "Ampliar conserva las fechas del plan.")
            if actual.fecha_fin < hoy_colombia():
                rechazar(status.HTTP_409_CONFLICT, "El plan ya venció: renuévalo en vez de ampliarlo.")
