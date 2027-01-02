"""Registrar una venta de la caja. Todo queda en una sola transaccion: la
venta, el pago, lo que se descuenta del inventario, lo que queda debiendo el
cliente y, si es factura, el documento que despues sale a la DIAN (ColaDian).
La venta no espera a la DIAN."""

import uuid
from datetime import date, timedelta
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from src.application.caja_service import CajaService
from src.application.cliente_service import ClienteService
from src.application.cola_dian import ColaDian
from src.application.credito_facturas import CreditoFacturas, controla_credito, formatear_pesos
from src.application.habilitacion_dian_service import HabilitacionDianService
from src.application.inventario_documentos import InventarioDocumentos
from src.application.producto_service import ProductoService
from src.application.resolucion_dian_service import ResolucionDianService
from src.application.suscripcion_service import verificar_cupo_disponible, verificar_plan_vigente
from src.application.turno_service import TurnoService
from src.core.alegra_client import AlegraClient
from src.core.calculo_venta import LineaPorCobrar, cobrar_lineas
from src.core.tiempo import hoy_colombia
from src.domain.caja import CERO, MEDIO_EFECTIVO, CrearVentaRequest, PagoRequest
from src.domain.credito import IDENTIFICACION_CONSUMIDOR_FINAL
from src.domain.factura import FORMA_PAGO_CREDITO
from src.domain.medio_pago import MEDIOS_PAGO
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import (
    Caja,
    CambioPrecio,
    Cliente,
    CuentaCobrar,
    Empresa,
    Factura,
    FacturaLinea,
    Producto,
    Turno,
    Venta,
    VentaLinea,
    VentaPago,
)

FORMA_PAGO_CONTADO = "1"
# "Acuerdo mutuo": lo que la DIAN pide cuando aun no se sabe como va a pagar.
METODO_SIN_DEFINIR = "ZZZ"
PREFIJO_REMISION = "REM"


def _conflicto(mensaje: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, mensaje)


def repartir_pagos(pagos: list[PagoRequest], total: Decimal, a_credito: bool) -> tuple[dict[str, Decimal], Decimal, Decimal]:
    """(lo que queda en la caja por medio, lo que queda debiendo, el cambio)."""
    por_medio: dict[str, Decimal] = {}
    for pago in pagos:
        por_medio[pago.medio] = por_medio.get(pago.medio, CERO) + pago.valor
    recibido = sum(por_medio.values(), CERO)
    if a_credito:
        if recibido >= total:
            raise _conflicto("Si el cliente paga todo ahora, la venta no es a crédito.")
        return por_medio, total - recibido, CERO
    if recibido < total:
        raise _conflicto(f"Faltan {formatear_pesos(total - recibido)} por cobrar.")
    cambio = recibido - total
    if cambio > por_medio.get(MEDIO_EFECTIVO, CERO):
        raise _conflicto("Lo pagado sin efectivo supera el total de la venta.")
    if cambio:
        por_medio[MEDIO_EFECTIVO] -= cambio
    return {medio: valor for medio, valor in por_medio.items() if valor > 0}, CERO, cambio


class VentaService:
    def __init__(self, db: Session, alegra_client: AlegraClient | None = None):
        self.db = db
        self._alegra_client = alegra_client
        self.inventario = InventarioDocumentos(db)

    def crear(self, empresa_id: uuid.UUID, data: CrearVentaRequest, usuario_id: uuid.UUID) -> Venta:
        if (repetida := self._repetida(empresa_id, data)) is not None:
            return repetida
        empresa = self.db.get(Empresa, empresa_id)
        self._exigir_tipo(empresa, data.tipo)

        # Desde aqui, una venta a la vez por caja.
        turno = TurnoService(self.db).exigir_abierto(empresa_id)
        if (repetida := self._repetida(empresa_id, data)) is not None:
            return repetida
        if data.tipo == "factura":
            verificar_cupo_disponible(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)

        cliente = self._cliente(empresa_id, data)
        venta = Venta(
            id=data.id, empresa_id=empresa_id, caja_id=turno.caja_id, turno_id=turno.id, cliente_id=cliente.id,
            usuario_id=usuario_id, tipo=data.tipo,
        )
        cambios = self._poner_lineas(venta, data)
        if venta.total != data.total:
            raise _conflicto(
                f"El total cambió: ahora es {formatear_pesos(venta.total)}. Revisa los precios y cobra de nuevo."
            )
        self._poner_pago(venta, data, cliente)
        self.inventario.exigir(empresa, venta.lineas)
        self._poner_numero(venta, turno)

        self.db.add(venta)
        self.db.add_all(
            CambioPrecio(
                empresa_id=empresa_id, producto_id=producto.id, venta=venta, usuario_id=usuario_id, alcance="venta",
                anterior=anterior, nuevo=nuevo,
            )
            for producto, anterior, nuevo in cambios
        )
        self.db.flush()
        if venta.factura is not None:
            self.inventario.descontar_factura_de_caja(venta.factura)
            ColaDian(self.db).agregar(venta.factura)
        else:
            self.inventario.descontar_remision(venta)
        self._anotar_credito(venta)
        self.db.commit()
        return venta

    # --- Permisos ------------------------------------------------------------

    def _repetida(self, empresa_id: uuid.UUID, data: CrearVentaRequest) -> Venta | None:
        """La misma venta enviada otra vez porque no llego la respuesta."""
        venta = self.db.get(Venta, data.id)
        if venta is None:
            return None
        if venta.empresa_id != empresa_id:
            raise _conflicto("No se pudo registrar la venta. Inténtalo de nuevo.")
        if (venta.tipo, venta.total, len(venta.lineas)) != (data.tipo, data.total, len(data.lineas)):
            raise _conflicto(f"Esta venta ya quedó registrada como {venta.numero}. Empieza una nueva para lo que cambiaste.")
        return venta

    def _exigir_tipo(self, empresa: Empresa, tipo: str) -> None:
        verificar_plan_vigente(self.db, empresa.id, PRODUCTO_PUNTO_VENTA)
        if tipo == "remision":
            if not empresa.remisiones_activas:
                raise _conflicto("Las remisiones están apagadas. Actívalas en Configuración, Punto de venta.")
            return
        caja = CajaService(self.db).principal(empresa.id)
        if motivo := motivo_sin_resolucion(self.db, empresa, caja):
            raise _conflicto(motivo)
        # Solo consulta a Alegra la primera vez, antes de tomar la caja.
        HabilitacionDianService(self.db, self._alegra_client).verificar_habilitada(empresa.id, "facturacion")

    def _cliente(self, empresa_id: uuid.UUID, data: CrearVentaRequest) -> Cliente:
        servicio = ClienteService(self.db)
        if data.cliente_id is None:
            cliente = servicio.consumidor_final(empresa_id)
        else:
            # Bloqueado: dos ventas juntas no pueden usar el mismo cupo de credito.
            cliente = servicio.obtener(empresa_id, data.cliente_id)
            self.db.refresh(cliente, with_for_update={"key_share": True})
        if data.a_credito and cliente.numero_identificacion == IDENTIFICACION_CONSUMIDOR_FINAL:
            raise _conflicto("A consumidor final no se le vende a crédito: elige al cliente.")
        return cliente

    # --- Partes de la venta --------------------------------------------------

    def _poner_lineas(self, venta: Venta, data: CrearVentaRequest) -> list[tuple[Producto, Decimal, Decimal]]:
        """Devuelve los precios que se cambiaron solo para esta venta."""
        servicio = ProductoService(self.db)
        productos = [servicio.obtener(venta.empresa_id, li.producto_id) for li in data.lineas]
        cambios, por_cobrar = [], []
        for linea, producto in zip(data.lineas, productos):
            catalogo = Decimal(str(producto.precio_final))
            precio = catalogo if linea.precio is None else linea.precio
            if precio <= 0:
                raise _conflicto(f"{producto.nombre} no tiene precio. Escríbelo para venderlo.")
            if precio != catalogo:
                cambios.append((producto, catalogo, precio))
            por_cobrar.append(
                LineaPorCobrar(
                    cantidad=Decimal(str(linea.cantidad)), precio=precio, tarifa=Decimal(producto.tarifa_impuesto or 0),
                    descuento=linea.descuento, excluido_unitario=Decimal(producto.valor_impuesto_excluido or 0),
                )
            )
        try:
            cobradas = cobrar_lineas(por_cobrar, data.descuento)
        except ValueError as exc:
            raise _conflicto(str(exc)) from exc

        venta.lineas = []
        for orden, (producto, pedida, cobrada) in enumerate(zip(productos, por_cobrar, cobradas)):
            venta.lineas.append(
                VentaLinea(
                    orden=orden, producto_id=producto.id, codigo=producto.codigo, descripcion=producto.nombre,
                    unidad_medida=producto.unidad_medida, cantidad=pedida.cantidad, precio=pedida.precio,
                    descuento=cobrada.descuento, tributo=producto.tributo, tarifa_impuesto=pedida.tarifa,
                    subtotal=cobrada.subtotal, valor_impuesto_excluido=cobrada.excluido, impuesto=cobrada.impuesto,
                    total=cobrada.total,
                )
            )
        venta.subtotal = sum((c.subtotal for c in cobradas), CERO)
        venta.impuestos = sum((c.impuesto for c in cobradas), CERO)
        venta.descuentos = sum((c.descuento for c in cobradas), CERO)
        venta.total = sum((c.total for c in cobradas), CERO)
        return cambios

    def _poner_pago(self, venta: Venta, data: CrearVentaRequest, cliente: Cliente) -> None:
        por_medio, venta.a_credito, venta.cambio = repartir_pagos(data.pagos, venta.total, data.a_credito)
        venta.pagos = [VentaPago(orden=i, medio=m, valor=v) for i, (m, v) in enumerate(por_medio.items())]
        if venta.a_credito:
            venta.vencimiento = self._autorizar_credito(venta, cliente, data.vencimiento)

    def _autorizar_credito(self, venta: Venta, cliente: Cliente, vencimiento: date | None) -> date:
        hoy = hoy_colombia()
        if controla_credito(self.db, venta.empresa_id):
            CreditoFacturas(self.db).exigir_cupo(venta.empresa_id, cliente, venta.a_credito)
            return hoy + timedelta(days=cliente.credito_plazo_dias)
        # Sin control no queda anotado quien debe: con la factura al menos hay un titulo.
        if venta.tipo == "remision":
            raise _conflicto("Para vender a crédito con remisión, activa el control de crédito.")
        if vencimiento is None or vencimiento < hoy:
            raise _conflicto("Escribe hasta cuándo tiene el cliente para pagar.")
        return vencimiento

    def _anotar_credito(self, venta: Venta) -> None:
        if venta.a_credito and controla_credito(self.db, venta.empresa_id):
            self.db.add(
                CuentaCobrar(
                    empresa_id=venta.empresa_id, cliente_id=venta.cliente_id, venta_id=venta.id,
                    factura_id=venta.factura_id, fecha=hoy_colombia(), vencimiento=venta.vencimiento,
                    valor=venta.a_credito,
                )
            )

    def _poner_numero(self, venta: Venta, turno: Turno) -> None:
        if venta.tipo == "remision":
            consecutivo = self.db.execute(
                update(Caja)
                .where(Caja.id == turno.caja_id)
                .values(consecutivo_remision=Caja.consecutivo_remision + 1)
                .returning(Caja.consecutivo_remision)
            ).scalar_one()
            venta.numero = f"{PREFIJO_REMISION}{consecutivo}"
            return
        resoluciones = ResolucionDianService(self.db)
        resolucion = resoluciones.obtener_o_404(venta.empresa_id, venta.caja_id)
        consecutivo = resoluciones.tomar_consecutivo(venta.empresa_id, venta.caja_id)
        venta.numero = f"{resolucion.prefijo}{consecutivo}"
        venta.factura = self._factura(venta, consecutivo)

    @staticmethod
    def _factura(venta: Venta, consecutivo: int) -> Factura:
        principal = max(venta.pagos, key=lambda p: p.valor, default=None)
        factura = Factura(
            empresa_id=venta.empresa_id, cliente_id=venta.cliente_id, caja_id=venta.caja_id, fecha=hoy_colombia(),
            consecutivo=consecutivo, numero_completo=venta.numero, estado="pendiente", subtotal=venta.subtotal,
            total_impuestos=venta.impuestos, total=venta.total,
            forma_pago=FORMA_PAGO_CREDITO if venta.a_credito else FORMA_PAGO_CONTADO,
            metodo_pago=MEDIOS_PAGO[principal.medio].codigo_dian if principal else METODO_SIN_DEFINIR,
            fecha_vencimiento=venta.vencimiento,
        )
        for linea in venta.lineas:
            linea.factura_linea = FacturaLinea(
                producto_id=linea.producto_id, codigo=linea.codigo, descripcion=linea.descripcion,
                unidad_medida=linea.unidad_medida, cantidad=linea.cantidad,
                precio_unitario=round(linea.subtotal / linea.cantidad, 2), tributo=linea.tributo,
                tarifa_impuesto=linea.tarifa_impuesto, subtotal_linea=linea.subtotal,
                valor_impuesto_excluido=linea.valor_impuesto_excluido, impuesto_linea=linea.impuesto,
                total_linea=linea.total,
            )
            factura.lineas.append(linea.factura_linea)
        return factura


def motivo_sin_resolucion(db: Session, empresa: Empresa, caja: Caja) -> str | None:
    """Por que la caja no puede numerar una factura, sin consultar a Alegra."""
    if not empresa.id_alegra:
        return "Tu empresa todavía no está habilitada para emitir documentos electrónicos. Escríbenos para activarla."
    resolucion = ResolucionDianService(db).obtener(empresa.id, caja.id)
    if resolucion is None:
        return "Falta la resolución DIAN de la caja. Agrégala en Configuración, Resoluciones DIAN."
    if resolucion.fecha_fin < hoy_colombia():
        return "La resolución DIAN de la caja ya venció. Actualízala en Configuración, Resoluciones DIAN."
    if resolucion.consecutivo_actual > resolucion.rango_maximo:
        return "Se agotó la numeración de la resolución DIAN de la caja. Agrega una nueva en Configuración."
    return None
