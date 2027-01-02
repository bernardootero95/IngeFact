import uuid
from collections import defaultdict

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from src.application.caja_service import CajaService
from src.application.credito_facturas import controla_credito
from src.application.suscripcion_service import documentos_disponibles, documentos_en_vuelo, motivo_plan_no_vigente
from src.application.suscripcion_service import mensaje_cupo_agotado
from src.application.turno_service import TurnoService
from src.application.venta_service import motivo_sin_resolucion
from src.domain.caja import (
    CERO,
    EstadoCajaResponse,
    FiltroVentas,
    ImpuestoVenta,
    LineaVentaResponse,
    PagoResponse,
    ResolucionVenta,
    VentaListItemResponse,
    VentaResponse,
    VentasResponse,
)
from src.domain.medio_pago import MEDIOS_PAGO
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import Cliente, Empresa, EnvioDian, Factura, ResolucionDian, Venta

POR_PAGINA = 30


class VentasConsulta:
    def __init__(self, db: Session):
        self.db = db

    def estado_caja(self, empresa_id: uuid.UUID) -> EstadoCajaResponse:
        empresa = self.db.get(Empresa, empresa_id)
        caja = CajaService(self.db).principal(empresa_id)
        turnos = TurnoService(self.db)
        turno = turnos.abierto(empresa_id, caja.id)
        sin_plan = motivo_plan_no_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        disponibles = None
        sin_factura = sin_plan or motivo_sin_resolucion(self.db, empresa, caja)
        if sin_plan is None:
            en_vuelo = documentos_en_vuelo(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
            disponibles = max(documentos_disponibles(self.db, empresa_id, PRODUCTO_PUNTO_VENTA) - en_vuelo, 0)
            if disponibles == 0 and sin_factura is None:
                sin_factura = mensaje_cupo_agotado(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        return EstadoCajaResponse(
            caja_id=caja.id,
            caja=caja.nombre,
            turno=turnos.resumen(turno) if turno else None,
            remisiones_activas=empresa.remisiones_activas,
            control_credito=controla_credito(self.db, empresa_id),
            bloquea_sin_existencias=not empresa.vender_sin_existencias,
            motivo_sin_factura=sin_factura,
            motivo_sin_venta=sin_plan,
            documentos_disponibles=disponibles,
            por_corregir=self._contar([Venta.empresa_id == empresa_id, Factura.estado == "rechazada"]),
        )

    def _contar(self, donde: list) -> int:
        return self.db.execute(
            select(func.count())
            .select_from(Venta)
            .join(Cliente, Cliente.id == Venta.cliente_id)
            .outerjoin(Factura, Factura.id == Venta.factura_id)
            .where(*donde)
        ).scalar_one()

    def listar(
        self, empresa_id: uuid.UUID, *, filtro: FiltroVentas = "todas", turno_id: uuid.UUID | None = None,
        search: str | None = None, pagina: int = 1,
    ) -> VentasResponse:
        donde = [Venta.empresa_id == empresa_id]
        if filtro in ("factura", "remision"):
            donde.append(Venta.tipo == filtro)
        elif filtro == "por_enviar":
            donde.append(Factura.estado.in_(("pendiente", "enviada")))
        elif filtro == "por_corregir":
            donde.append(Factura.estado == "rechazada")
        if turno_id:
            donde.append(Venta.turno_id == turno_id)
        if search and search.strip():
            texto = f"%{search.strip()}%"
            donde.append(
                or_(Venta.numero.ilike(texto), Cliente.nombre.ilike(texto), Cliente.numero_identificacion.ilike(texto))
            )
        ventas = self.db.execute(
            select(Venta)
            .join(Cliente, Cliente.id == Venta.cliente_id)
            .outerjoin(Factura, Factura.id == Venta.factura_id)
            .where(*donde)
            .options(selectinload(Venta.cliente), selectinload(Venta.factura))
            .order_by(Venta.creado.desc(), Venta.id)
            .offset((pagina - 1) * POR_PAGINA)
            .limit(POR_PAGINA)
        ).scalars()
        return VentasResponse(
            items=[VentaListItemResponse(**self._item(v)) for v in ventas],
            total=self._contar(donde),
            pagina=pagina,
            por_pagina=POR_PAGINA,
        )

    def venta(self, empresa_id: uuid.UUID, venta_id: uuid.UUID) -> Venta:
        venta = self.db.execute(
            select(Venta).where(Venta.id == venta_id, Venta.empresa_id == empresa_id)
        ).scalar_one_or_none()
        if venta is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Venta no encontrada.")
        return venta

    def detalle(self, venta: Venta) -> VentaResponse:
        factura = venta.factura
        envio = self.db.get(EnvioDian, factura.id) if factura and factura.estado == "pendiente" else None
        return VentaResponse(
            **self._item(venta),
            turno_id=venta.turno_id,
            caja=venta.caja.nombre,
            vendedor=venta.usuario.nombre if venta.usuario else None,
            cliente_id=venta.cliente_id,
            cliente_identificacion=self._identificacion(venta.cliente),
            subtotal=venta.subtotal,
            impuestos=venta.impuestos,
            descuentos=venta.descuentos,
            detalle_impuestos=self._impuestos(venta),
            lineas=[
                LineaVentaResponse(
                    producto_id=li.producto_id, codigo=li.codigo, descripcion=li.descripcion,
                    unidad_medida=li.unidad_medida, cantidad=li.cantidad, precio=li.precio, descuento=li.descuento,
                    tarifa_impuesto=li.tarifa_impuesto, impuesto=li.impuesto, total=li.total,
                )
                for li in venta.lineas
            ],
            pagos=[PagoResponse(medio=p.medio, nombre=MEDIOS_PAGO[p.medio].nombre, valor=p.valor) for p in venta.pagos],
            recibido=venta.total - venta.a_credito + venta.cambio,
            cambio=venta.cambio,
            vencimiento=venta.vencimiento,
            cufe=factura.cufe if factura else None,
            qr=factura.qr_code_content if factura else None,
            razon_rechazo=factura.razon_rechazo if factura else None,
            error_envio=envio.error if envio else None,
            resolucion=self._resolucion(venta) if factura else None,
        )

    # --- Internos ------------------------------------------------------------

    @staticmethod
    def _identificacion(cliente: Cliente) -> str:
        dv = f"-{cliente.digito_verificacion}" if cliente.digito_verificacion else ""
        return f"{cliente.numero_identificacion}{dv}"

    @staticmethod
    def _item(venta: Venta) -> dict:
        return {
            "id": venta.id,
            "tipo": venta.tipo,
            "numero": venta.numero,
            "cliente": venta.cliente.nombre,
            "total": venta.total,
            "a_credito": venta.a_credito,
            "estado_dian": venta.factura.estado if venta.factura else None,
            "factura_id": venta.factura_id,
            "creado": venta.creado,
        }

    @staticmethod
    def _impuestos(venta: Venta) -> list[ImpuestoVenta]:
        por_tarifa = defaultdict(lambda: [CERO, CERO])
        for linea in venta.lineas:
            if linea.impuesto > 0:
                por_tarifa[linea.tarifa_impuesto][0] += linea.subtotal - linea.valor_impuesto_excluido
                por_tarifa[linea.tarifa_impuesto][1] += linea.impuesto
        return [ImpuestoVenta(tarifa=t, base=base, valor=valor) for t, (base, valor) in sorted(por_tarifa.items())]

    def _resolucion(self, venta: Venta) -> ResolucionVenta | None:
        """La de la caja, si es la que numero esta venta (pudo cambiar despues)."""
        r = self.db.execute(select(ResolucionDian).where(ResolucionDian.caja_id == venta.caja_id)).scalar_one_or_none()
        if r is None or not numero_es_de(r, venta.factura):
            return None
        return ResolucionVenta(
            numero=r.numero_resolucion, prefijo=r.prefijo, desde=r.rango_minimo, hasta=r.rango_maximo,
            fecha_inicio=r.fecha_inicio, fecha_fin=r.fecha_fin,
        )


def numero_es_de(resolucion: ResolucionDian, factura: Factura) -> bool:
    return (
        factura.numero_completo == f"{resolucion.prefijo}{factura.consecutivo}"
        and resolucion.rango_minimo <= factura.consecutivo <= resolucion.rango_maximo
    )
