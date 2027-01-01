import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from src.application.compra_lectura import CompraLectura, item_de_lista, unitarios
from src.application.consulta_factura_dian import consultar_factura_dian
from src.application.equivalencias_proveedor import EquivalenciasProveedor
from src.application.inventario_service import InventarioService
from src.application.kardex_inventario import KardexInventario
from src.application.precios_compra import PreciosCompra
from src.application.proveedor_service import ProveedorService
from src.application.suscripcion_service import verificar_plan_vigente
from src.core.alegra_client import AlegraClient
from src.core.factura_ubl_parser import (
    DetalleFacturaUbl,
    FacturaUblInvalida,
    LineaFacturaUbl,
    ResumenFacturaUbl,
    parsear_detalle_ubl,
)
from src.core.tiempo import ahora_colombia, hoy_colombia
from src.domain.compra import (
    ESTADO_ANULADA,
    ESTADO_BORRADOR,
    ESTADO_CONFIRMADA,
    MAX_LINEAS,
    REGIMEN_NO_RESPONSABLE_IVA,
    AnularCompraRequest,
    AsignarProductosRequest,
    CompraManualRequest,
    CompraPorCufeRequest,
    CompraResponse,
    ComprasResponse,
    LineaCompraRequest,
    PrecioAnteriorDeProducto,
    PreciosAnterioresRequest,
    numero_clave,
    pesos,
    unidades_de,
    valores_linea,
)
from src.domain.inventario import (
    CERO,
    MAX_COSTO,
    TIPO_ANULACION_COMPRA,
    TIPO_COMPRA,
    IniciarExistenciaRequest,
)
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import (
    Compra,
    CompraLinea,
    Empresa,
    Existencia,
    MovimientoInventario,
    Producto,
    Proveedor,
)

POR_PAGINA = 50
MAX_VALOR = Decimal("9999999999999")
MENSAJE_REPETIDA = "Ya registraste esa factura de este proveedor."


def _conflicto(mensaje: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, mensaje)


def _invalida(mensaje: str) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, mensaje)


class CompraService:
    """Compras a proveedores. En borrador no mueven nada; al confirmarlas,
    la mercancia entra al inventario con su costo."""

    def __init__(self, db: Session, alegra_client: AlegraClient | None = None):
        self.db = db
        self._alegra_client = alegra_client
        self.kardex = KardexInventario(db)

    # --- Consulta ------------------------------------------------------------

    def listar(
        self, empresa_id: uuid.UUID, *, search: str | None = None, estado: str | None = None, pagina: int = 1
    ) -> ComprasResponse:
        condiciones = [Compra.empresa_id == empresa_id]
        if estado:
            condiciones.append(Compra.estado == estado)
        if search and search.strip():
            texto = f"%{search.strip()}%"
            opciones = [Compra.proveedor_nombre.ilike(texto), Compra.proveedor_nit.ilike(texto)]
            opciones.append(Compra.numero.ilike(texto))
            if clave := numero_clave(search):
                opciones.append(Compra.numero_clave.ilike(f"%{clave}%"))
            condiciones.append(or_(*opciones))
        total = self.db.execute(select(func.count()).select_from(Compra).where(*condiciones)).scalar_one()
        compras = self.db.execute(
            select(Compra)
            .where(*condiciones)
            .order_by(Compra.fecha.desc(), Compra.creado.desc(), Compra.id)
            .offset((pagina - 1) * POR_PAGINA)
            .limit(POR_PAGINA)
        ).scalars()
        return ComprasResponse(
            items=[item_de_lista(c) for c in compras], total=total, pagina=pagina, por_pagina=POR_PAGINA
        )

    def detalle(self, empresa_id: uuid.UUID, compra_id: uuid.UUID) -> CompraResponse:
        return CompraLectura(self.db).detalle(self._obtener(empresa_id, compra_id))

    def precios_anteriores(
        self, empresa_id: uuid.UUID, data: PreciosAnterioresRequest
    ) -> list[PrecioAnteriorDeProducto]:
        precios = PreciosCompra(self.db).anteriores(empresa_id, set(data.producto_ids), data.fecha)
        return [PrecioAnteriorDeProducto(producto_id=i, **p.model_dump()) for i, p in precios.items()]

    # --- Borradores ----------------------------------------------------------

    def crear(self, empresa_id: uuid.UUID, data: CompraManualRequest, usuario_id: uuid.UUID) -> CompraResponse:
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        compra = Compra(empresa_id=empresa_id, usuario_id=usuario_id)
        self._escribir_manual(compra, data)
        return self._guardar(compra)

    def actualizar(self, empresa_id: uuid.UUID, compra_id: uuid.UUID, data: CompraManualRequest) -> CompraResponse:
        compra = self._borrador(empresa_id, compra_id)
        if compra.cufe:
            raise _conflicto("Esta compra se leyó de la DIAN: solo se eligen sus productos.")
        self._escribir_manual(compra, data)
        return self._guardar(compra)

    def crear_por_cufe(
        self, empresa_id: uuid.UUID, data: CompraPorCufeRequest, usuario_id: uuid.UUID
    ) -> CompraResponse:
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        cufe = data.cufe.lower()
        self._exigir_sin_registrar(empresa_id, Compra.cufe == cufe)
        factura = consultar_factura_dian(
            self._alegra_client or AlegraClient(), cufe, no_autorizada="no se puede registrar como compra"
        )
        try:
            detalle = parsear_detalle_ubl(factura.xml)
        except FacturaUblInvalida as exc:
            raise _invalida(str(exc)) from exc
        empresa = self.db.get(Empresa, empresa_id)
        self._revisar_factura(empresa, factura.resumen, detalle)
        compra = self._desde_factura(empresa, cufe, factura.resumen, detalle)
        compra.usuario_id = usuario_id
        EquivalenciasProveedor(self.db).proponer(compra)
        return self._guardar(compra)

    def asignar(self, empresa_id: uuid.UUID, compra_id: uuid.UUID, data: AsignarProductosRequest) -> CompraResponse:
        """A que producto propio corresponde cada linea de una factura electronica."""
        compra = self._borrador(empresa_id, compra_id)
        if not compra.cufe:
            raise _conflicto("Esta compra se escribió a mano: edítala completa.")
        lineas = {linea.id: linea for linea in compra.lineas}
        if not {a.id for a in data.lineas} <= lineas.keys():
            raise _invalida("Una de las líneas no es de esta compra.")
        productos = self._productos(empresa_id, {a.producto_id for a in data.lineas if a.producto_id})
        for a in data.lineas:
            linea = lineas[a.id]
            self._unidades(linea.cantidad, a.unidades_por_empaque)
            linea.producto = productos[a.producto_id] if a.producto_id and not a.sin_inventario else None
            linea.unidades_por_empaque = a.unidades_por_empaque if not a.sin_inventario else Decimal(1)
            linea.sin_inventario = a.sin_inventario
        compra.notas = data.notas
        return self._guardar(compra)

    def eliminar(self, empresa_id: uuid.UUID, compra_id: uuid.UUID) -> None:
        self.db.delete(self._borrador(empresa_id, compra_id))
        self.db.commit()

    # --- Confirmar y anular --------------------------------------------------

    def confirmar(self, empresa_id: uuid.UUID, compra_id: uuid.UUID, usuario_id: uuid.UUID) -> CompraResponse:
        compra = self._borrador(empresa_id, compra_id)
        compra.iva_en_costo = self._iva_en_costo(self.db.get(Empresa, empresa_id))
        self._exigir_productos(compra)
        anteriores = PreciosCompra(self.db).anteriores(
            empresa_id, {li.producto_id for li in compra.lineas if li.producto_id}, compra.fecha
        )
        for linea in compra.lineas:
            linea.precio_unitario, linea.costo_unitario = unitarios(compra, linea)
            if linea.costo_unitario > MAX_COSTO:
                raise _invalida(f"Revisa las unidades de «{linea.descripcion}»: cada una queda costando demasiado.")
            anterior = anteriores.get(linea.producto_id)
            linea.anterior = anterior.model_dump(mode="json") if anterior else None
        self._entrar_al_inventario(compra, usuario_id)
        if compra.cufe:
            EquivalenciasProveedor(self.db).recordar(compra)
        compra.estado = ESTADO_CONFIRMADA
        compra.confirmada = ahora_colombia()
        return self._guardar(compra)

    def anular(
        self, empresa_id: uuid.UUID, compra_id: uuid.UUID, data: AnularCompraRequest, usuario_id: uuid.UUID
    ) -> CompraResponse:
        compra = self._para_cambiar(empresa_id, compra_id)
        if compra.estado != ESTADO_CONFIRMADA:
            raise _conflicto("Solo se anula una compra confirmada.")
        entradas = self.db.execute(
            select(MovimientoInventario)
            .where(MovimientoInventario.compra_id == compra.id, MovimientoInventario.tipo == TIPO_COMPRA)
            .order_by(MovimientoInventario.orden)
        ).scalars().all()
        existencias = self.kardex.bloquear(empresa_id, [e.producto_id for e in entradas])
        for entrada in entradas:
            existencia = existencias.get(entrada.producto_id)
            # Si el producto se dejo de controlar o se volvio a contar desde
            # cero, lo de esta compra ya no esta en la cuenta.
            if existencia is None or entrada.creado < existencia.desde:
                continue
            self.kardex.anular_entrada(
                existencia, entrada, tipo=TIPO_ANULACION_COMPRA, nota=data.motivo, usuario_id=usuario_id,
                compra_id=compra.id, compra_linea_id=entrada.compra_linea_id,
            )
        compra.estado = ESTADO_ANULADA
        compra.anulada = ahora_colombia()
        compra.motivo_anulacion = data.motivo
        return self._guardar(compra)

    def _exigir_productos(self, compra: Compra) -> None:
        for linea in compra.lineas:
            if linea.sin_inventario:
                continue
            if linea.producto is None:
                raise _conflicto(f"Elige qué producto tuyo es «{linea.descripcion}».")
            if linea.producto.eliminado is not None:
                raise _conflicto(f"El producto «{linea.producto.nombre}» ya no existe. Elige otro.")

    def _entrar_al_inventario(self, compra: Compra, usuario_id: uuid.UUID) -> None:
        lineas = [li for li in compra.lineas if li.producto is not None and li.producto.tipo == "bien"]
        costos = {li.producto_id: li.costo_unitario for li in lineas}
        self._empezar_a_controlar(compra.empresa_id, costos, usuario_id)
        existencias = self.kardex.bloquear(compra.empresa_id, list(costos))
        entro = ahora_colombia()
        for linea in lineas:
            self.kardex.entrada(
                existencias[linea.producto_id],
                unidades_de(linea.cantidad, linea.unidades_por_empaque),
                linea.costo_unitario,
                tipo=TIPO_COMPRA,
                usuario_id=usuario_id,
                compra_id=compra.id,
                compra_linea_id=linea.id,
                # No la hora de la transaccion: seria anterior al inicio del conteo.
                creado=entro,
            )

    def _empezar_a_controlar(
        self, empresa_id: uuid.UUID, costos: dict[uuid.UUID, Decimal], usuario_id: uuid.UUID
    ) -> None:
        """Un producto sin existencias empieza a contarse con esta compra."""
        controlados = set(
            self.db.execute(
                select(Existencia.producto_id).where(Existencia.producto_id.in_(costos), Existencia.activa)
            ).scalars()
        )
        nuevos = [
            (producto_id, IniciarExistenciaRequest(cantidad=CERO, costo_unitario=costo))
            for producto_id, costo in costos.items()
            if producto_id not in controlados
        ]
        if nuevos:
            InventarioService(self.db).iniciar_varios(empresa_id, nuevos, usuario_id)

    # --- Armar la compra -----------------------------------------------------

    def _escribir_manual(self, compra: Compra, data: CompraManualRequest) -> None:
        if data.fecha > hoy_colombia():
            raise _invalida("La fecha de la compra no puede ser futura.")
        proveedor = ProveedorService(self.db).obtener(compra.empresa_id, data.proveedor_id)
        productos = self._productos(compra.empresa_id, {li.producto_id for li in data.lineas})
        if clave := numero_clave(data.numero):
            self._exigir_sin_registrar(
                compra.empresa_id,
                Compra.numero_clave == clave,
                Compra.proveedor_nit == proveedor.numero_identificacion,
                excluir_id=compra.id,
            )
        compra.proveedor_id = proveedor.id
        compra.proveedor_nombre = proveedor.nombre
        compra.proveedor_nit = proveedor.numero_identificacion
        compra.numero = data.numero
        compra.numero_clave = clave
        compra.fecha = data.fecha
        compra.costos_con_iva = data.costos_con_iva
        compra.notas = data.notas
        compra.descuento = compra.cargos = CERO
        compra.lineas = [
            self._linea_manual(i, li, productos[li.producto_id], data.costos_con_iva)
            for i, li in enumerate(data.lineas, start=1)
        ]
        self._totalizar(compra)

    @staticmethod
    def _linea_manual(posicion: int, data: LineaCompraRequest, producto: Producto, con_iva: bool) -> CompraLinea:
        subtotal, iva = valores_linea(data.cantidad, data.costo, data.tarifa_iva, con_iva)
        return CompraLinea(
            posicion=posicion,
            producto=producto,
            descripcion=producto.nombre[:500],
            sin_inventario=False,
            cantidad=data.cantidad,
            unidades_por_empaque=data.unidades_por_empaque,
            costo=data.costo,
            tarifa_iva=data.tarifa_iva,
            subtotal=subtotal,
            iva=iva,
            otros_impuestos=CERO,
        )

    def _revisar_factura(self, empresa: Empresa, resumen: ResumenFacturaUbl, detalle: DetalleFacturaUbl) -> None:
        if resumen.adquiriente_nit and resumen.adquiriente_nit != empresa.numero_identificacion:
            raise _conflicto("Esta factura no fue emitida a tu empresa: el NIT del comprador es otro.")
        if detalle.moneda != "COP":
            raise _invalida(f"Esta factura está en {detalle.moneda}. Regístrala a mano con los valores en pesos.")
        if not detalle.lineas:
            raise _invalida("La factura no trae productos. Regístrala a mano.")
        if len(detalle.lineas) > MAX_LINEAS:
            raise _invalida(f"La factura trae más de {MAX_LINEAS} líneas.")
        self._exigir_sin_registrar(
            empresa.id,
            Compra.numero_clave == numero_clave(resumen.numero),
            Compra.proveedor_nit == resumen.proveedor_nit,
        )

    def _desde_factura(
        self, empresa: Empresa, cufe: str, resumen: ResumenFacturaUbl, detalle: DetalleFacturaUbl
    ) -> Compra:
        proveedor = self.db.execute(
            select(Proveedor).where(
                Proveedor.empresa_id == empresa.id,
                Proveedor.numero_identificacion == resumen.proveedor_nit,
                Proveedor.eliminado.is_(None),
            )
        ).scalar_one_or_none()
        compra = Compra(
            empresa_id=empresa.id,
            proveedor_id=proveedor.id if proveedor else None,
            proveedor_nombre=resumen.proveedor_nombre[:255],
            proveedor_nit=resumen.proveedor_nit[:50],
            numero=resumen.numero[:50],
            numero_clave=numero_clave(resumen.numero[:50]),
            cufe=cufe,
            fecha=resumen.fecha,
            descuento=pesos(detalle.descuento),
            cargos=pesos(detalle.cargos),
            total_documento=pesos(Decimal(str(resumen.total))),
            lineas=[self._linea_de_factura(i, li) for i, li in enumerate(detalle.lineas, start=1)],
        )
        self._totalizar(compra)
        return compra

    def _linea_de_factura(self, posicion: int, linea: LineaFacturaUbl) -> CompraLinea:
        cantidad = self._unidades(linea.cantidad, Decimal(1))
        return CompraLinea(
            posicion=posicion,
            descripcion=linea.descripcion[:500],
            codigo_proveedor=linea.codigo[:100] if linea.codigo else None,
            codigo_barras=linea.codigo_barras[:100] if linea.codigo_barras else None,
            cantidad=cantidad,
            unidades_por_empaque=Decimal(1),
            costo=round(linea.subtotal / cantidad, 4),
            tarifa_iva=min(linea.tarifa_iva, Decimal(100)),
            subtotal=pesos(linea.subtotal),
            iva=pesos(linea.iva),
            otros_impuestos=pesos(linea.otros_impuestos),
        )

    def _totalizar(self, compra: Compra) -> None:
        for campo in ("subtotal", "iva", "otros_impuestos"):
            setattr(compra, campo, sum((getattr(linea, campo) for linea in compra.lineas), CERO))
        compra.total = compra.subtotal - compra.descuento + compra.cargos + compra.iva + compra.otros_impuestos
        if any(abs(v) > MAX_VALOR for v in (compra.total, compra.subtotal, compra.descuento, compra.cargos)):
            raise _invalida("El total de la compra es demasiado alto. Revisa cantidades y costos.")
        compra.iva_en_costo = self._iva_en_costo(self.db.get(Empresa, compra.empresa_id))

    @staticmethod
    def _iva_en_costo(empresa: Empresa) -> bool:
        return empresa.regimen_fiscal == REGIMEN_NO_RESPONSABLE_IVA

    @staticmethod
    def _unidades(cantidad: Decimal, por_empaque: Decimal) -> Decimal:
        try:
            return unidades_de(cantidad, por_empaque)
        except ValueError as exc:
            raise _invalida(str(exc)) from exc

    # --- Internos ------------------------------------------------------------

    def _obtener(self, empresa_id: uuid.UUID, compra_id: uuid.UUID) -> Compra:
        compra = self.db.execute(
            select(Compra)
            .where(Compra.id == compra_id, Compra.empresa_id == empresa_id)
            .options(selectinload(Compra.lineas).selectinload(CompraLinea.producto))
        ).scalar_one_or_none()
        if compra is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Compra no encontrada.")
        return compra

    def _para_cambiar(self, empresa_id: uuid.UUID, compra_id: uuid.UUID) -> Compra:
        """Bloqueada hasta el commit: dos clics en Confirmar no la entran dos veces."""
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        self.db.execute(
            select(Compra.id).where(Compra.id == compra_id, Compra.empresa_id == empresa_id).with_for_update()
        )
        self.db.expire_all()
        return self._obtener(empresa_id, compra_id)

    def _borrador(self, empresa_id: uuid.UUID, compra_id: uuid.UUID) -> Compra:
        compra = self._para_cambiar(empresa_id, compra_id)
        if compra.estado != ESTADO_BORRADOR:
            raise _conflicto("Esta compra ya se confirmó. Si tiene un error, anúlala y regístrala de nuevo.")
        return compra

    def _productos(self, empresa_id: uuid.UUID, producto_ids: set[uuid.UUID]) -> dict[uuid.UUID, Producto]:
        productos = {
            p.id: p
            for p in self.db.execute(
                select(Producto).where(
                    Producto.id.in_(producto_ids), Producto.empresa_id == empresa_id, Producto.eliminado.is_(None)
                )
            ).scalars()
        }
        if len(productos) < len(producto_ids):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Uno de los productos ya no existe. Elige otro.")
        return productos

    def _exigir_sin_registrar(self, empresa_id: uuid.UUID, *condicion, excluir_id: uuid.UUID | None = None) -> None:
        query = select(Compra.estado).where(
            Compra.empresa_id == empresa_id, Compra.estado != ESTADO_ANULADA, *condicion
        )
        if excluir_id is not None:
            query = query.where(Compra.id != excluir_id)
        estado = self.db.execute(query.limit(1)).scalar_one_or_none()
        if estado is not None:
            raise _conflicto(
                "Ya tienes esa factura de este proveedor en borrador." if estado == ESTADO_BORRADOR else MENSAJE_REPETIDA
            )

    @contextmanager
    def _sin_repetir(self) -> Iterator[None]:
        """Dos personas registrando la misma factura a la vez."""
        try:
            yield
        except IntegrityError as exc:
            self.db.rollback()
            if "uq_compras_" in str(exc.orig):
                raise _conflicto(MENSAJE_REPETIDA) from exc
            raise

    def _guardar(self, compra: Compra) -> CompraResponse:
        with self._sin_repetir():
            self.db.add(compra)
            self.db.commit()
        return self.detalle(compra.empresa_id, compra.id)
