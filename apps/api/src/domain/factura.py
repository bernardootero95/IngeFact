import uuid
from datetime import date, datetime

from pydantic import BaseModel, field_validator, model_validator

from src.domain.cantidad import cantidad_valida
from src.core.calculo_linea import base_gravable_iva

FORMA_PAGO_CREDITO = "2"
# Mismo tope que Alegra muestra en el PDF de sus facturas; suficiente para
# condiciones, referencias u ordenes de compra sin desbordar la representacion.
MAX_LARGO_NOTAS = 500


class LineaFacturaRequest(BaseModel):
    producto_id: uuid.UUID
    cantidad: float
    precio_unitario: float | None = None

    @field_validator("cantidad")
    @classmethod
    def cantidad_positiva(cls, v: float) -> float:
        return cantidad_valida(v)

    @field_validator("precio_unitario")
    @classmethod
    def precio_positivo(cls, v: float | None) -> float | None:
        if v is not None and v <= 0:
            raise ValueError("El precio debe ser mayor a 0.")
        return v


class CrearFacturaRequest(BaseModel):
    cliente_id: uuid.UUID
    fecha: date
    lineas: list[LineaFacturaRequest]
    notas: str | None = None

    @field_validator("lineas")
    @classmethod
    def al_menos_una_linea(cls, v: list[LineaFacturaRequest]) -> list[LineaFacturaRequest]:
        if not v:
            raise ValueError("La factura debe tener al menos una linea.")
        return v

    @field_validator("notas")
    @classmethod
    def normalizar_notas(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip()
        if len(v) > MAX_LARGO_NOTAS:
            raise ValueError(f"Las notas no pueden superar {MAX_LARGO_NOTAS} caracteres.")
        return v or None


class ActualizarFacturaRequest(CrearFacturaRequest):
    pass


class EnviarFacturaRequest(BaseModel):
    forma_pago: str
    metodo_pago: str
    fecha_vencimiento: date | None = None

    @field_validator("forma_pago", "metodo_pago")
    @classmethod
    def no_vacio(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("El campo no puede estar vacio.")
        return v

    @model_validator(mode="after")
    def fecha_vencimiento_si_credito(self) -> "EnviarFacturaRequest":
        """Alegra exige payments[].paymentDueDate cuando paymentForm es
        credito ("2") -- confirmado en la documentacion oficial, no es
        opcional en ese caso."""
        if self.forma_pago == FORMA_PAGO_CREDITO and self.fecha_vencimiento is None:
            raise ValueError("La fecha de vencimiento es obligatoria para facturas a credito.")
        return self


class FacturaLineaResponse(BaseModel):
    id: str
    producto_id: str
    codigo: str | None
    descripcion: str
    unidad_medida: str
    cantidad: float
    precio_unitario: float
    tributo: str | None
    tarifa_impuesto: float
    subtotal_linea: float
    valor_impuesto_excluido: float
    base_gravable_iva: float
    impuesto_linea: float
    total_linea: float

    @staticmethod
    def from_model(linea) -> "FacturaLineaResponse":
        return FacturaLineaResponse(
            id=str(linea.id),
            producto_id=str(linea.producto_id),
            codigo=linea.codigo,
            descripcion=linea.descripcion,
            unidad_medida=linea.unidad_medida,
            cantidad=float(linea.cantidad),
            precio_unitario=float(linea.precio_unitario),
            tributo=linea.tributo,
            tarifa_impuesto=float(linea.tarifa_impuesto),
            subtotal_linea=float(linea.subtotal_linea),
            valor_impuesto_excluido=float(linea.valor_impuesto_excluido),
            base_gravable_iva=base_gravable_iva(linea.subtotal_linea, linea.valor_impuesto_excluido),
            impuesto_linea=float(linea.impuesto_linea),
            total_linea=float(linea.total_linea),
        )


class CotizacionDeFacturaResponse(BaseModel):
    id: str
    numero_completo: str | None


class FacturaResponse(BaseModel):
    id: str
    cliente_id: str
    cliente_nombre: str
    fecha: date
    consecutivo: int | None
    numero_completo: str | None
    estado: str
    subtotal: float
    total_impuestos: float
    total: float
    forma_pago: str | None
    metodo_pago: str | None
    fecha_vencimiento: date | None
    notas: str | None
    cufe: str | None
    qr_code_content: str | None
    razon_rechazo: str | None
    notificaciones_dian: list | None
    fecha_envio: datetime | None
    fecha_respuesta: datetime | None
    creado: datetime
    cotizacion: CotizacionDeFacturaResponse | None
    # Caja de Punto de venta que la emitio; None = desde IngeFact.
    caja_id: str | None = None
    lineas: list[FacturaLineaResponse]

    @staticmethod
    def from_model(factura) -> "FacturaResponse":
        return FacturaResponse(
            id=str(factura.id),
            cliente_id=str(factura.cliente_id),
            cliente_nombre=factura.cliente.nombre,
            fecha=factura.fecha,
            consecutivo=factura.consecutivo,
            numero_completo=factura.numero_completo,
            estado=factura.estado,
            subtotal=float(factura.subtotal),
            total_impuestos=float(factura.total_impuestos),
            total=float(factura.total),
            forma_pago=factura.forma_pago,
            metodo_pago=factura.metodo_pago,
            fecha_vencimiento=factura.fecha_vencimiento,
            notas=factura.notas,
            cufe=factura.cufe,
            qr_code_content=factura.qr_code_content,
            razon_rechazo=factura.razon_rechazo,
            notificaciones_dian=factura.notificaciones_dian,
            fecha_envio=factura.fecha_envio,
            fecha_respuesta=factura.fecha_respuesta,
            creado=factura.creado,
            cotizacion=CotizacionDeFacturaResponse(
                id=str(factura.cotizacion.id), numero_completo=factura.cotizacion.numero_completo
            )
            if factura.cotizacion
            else None,
            caja_id=str(factura.caja_id) if factura.caja_id else None,
            lineas=[FacturaLineaResponse.from_model(linea) for linea in factura.lineas],
        )


class FacturaListItemResponse(BaseModel):
    """Version liviana para el listado -- sin lineas."""

    id: str
    cliente_nombre: str
    fecha: date
    numero_completo: str | None
    estado: str
    total: float
    cufe: str | None
    # Las de la caja se corrigen desde la caja, no desde el listado.
    caja_id: str | None = None

    @staticmethod
    def from_model(factura) -> "FacturaListItemResponse":
        return FacturaListItemResponse(
            id=str(factura.id),
            cliente_nombre=factura.cliente.nombre,
            fecha=factura.fecha,
            numero_completo=factura.numero_completo,
            estado=factura.estado,
            total=float(factura.total),
            cufe=factura.cufe,
            caja_id=str(factura.caja_id) if factura.caja_id else None,
        )
