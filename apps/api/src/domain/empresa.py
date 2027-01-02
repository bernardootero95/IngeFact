from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, EmailStr, field_validator, model_validator

from src.core.nit import is_valid_dv
from src.core.tiempo import hoy_colombia
from src.domain.estado_plan import VIGENTE, calcular_estado_plan
from src.domain.facturacion_plan import FacturaVentaResponse
from src.domain.producto_suscripcion import PRODUCTO_DOCUMENTOS


def _regimen_fiscal_valido(v: str | None) -> str | None:
    if v is None:
        return None
    v = v.strip()
    if not v:
        return None
    if v not in ("48", "49"):
        raise ValueError("El regimen fiscal debe ser 48 (responsable de IVA) o 49 (no responsable).")
    return v


# Correo que el sync con Alegra le pone a las empresas que alla no tienen uno.
# No es de nadie: no sirve como login ni para mandar credenciales.
CORREO_SIN_ASIGNAR = "sin_correo@empresa.com"


def _nombre_usuario_valido(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("El nombre del usuario administrador es obligatorio.")
    if len(v) > 200:
        raise ValueError("El nombre del usuario no puede superar 200 caracteres.")
    return v


class CrearEmpresaRequest(BaseModel):
    razon_social: str
    nombre_comercial: str | None = None
    numero_identificacion: str
    digito_verificacion: str
    tipo_identificacion: str = "31"
    direccion: str | None = None
    departamento: str | None = None
    municipio: str | None = None
    regimen: str = "R-99-PN"
    regimen_fiscal: str | None = None
    tipo_organizacion: str | None = None
    telefono: str | None = None
    correo_electronico: EmailStr
    notificacion_correo: bool = True
    nombre_usuario: str

    @field_validator("regimen_fiscal")
    @classmethod
    def regimen_fiscal_valido(cls, v: str | None) -> str | None:
        return _regimen_fiscal_valido(v)

    @field_validator("razon_social")
    @classmethod
    def razon_social_no_vacia(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("La razon social es obligatoria.")
        if len(v) > 200:
            raise ValueError("La razon social no puede superar 200 caracteres.")
        return v

    @field_validator("correo_electronico")
    @classmethod
    def correo_minusculas(cls, v: str) -> str:
        return v.lower()

    @field_validator("nombre_usuario")
    @classmethod
    def nombre_usuario_no_vacio(cls, v: str) -> str:
        return _nombre_usuario_valido(v)

    @field_validator("numero_identificacion")
    @classmethod
    def nit_formato(cls, v: str) -> str:
        # Persona natural: su NIT es la cedula, que puede tener 5 a 7 digitos.
        # 15 es el tope que cubre el algoritmo del DV (core/nit.py).
        v = v.strip()
        if not (5 <= len(v) <= 15) or not v.isdigit():
            raise ValueError("El NIT debe tener entre 5 y 15 digitos numericos.")
        return v

    @model_validator(mode="after")
    def dv_valido(self) -> "CrearEmpresaRequest":
        if not is_valid_dv(self.numero_identificacion, self.digito_verificacion):
            raise ValueError("El digito de verificacion no corresponde al NIT.")
        return self


class EmpresaResponse(BaseModel):
    id: str
    razon_social: str
    numero_identificacion: str
    id_alegra: str | None
    estado: str


class SuscripcionResponse(BaseModel):
    max_documentos: int
    documentos_usados: int
    fecha_inicio: date
    fecha_fin: date
    estado: str
    # vigente | sin_cupo | vencido (ver domain/estado_plan.py).
    estado_plan: str = VIGENTE
    # Dias de calendario (Colombia) hasta fecha_fin: 0 = vence hoy, negativo = vencido.
    dias_para_vencer: int | None = None

    model_config = {"from_attributes": True}


class SuscripcionPuntoVentaResponse(SuscripcionResponse):
    """`max_documentos` es el cupo de cada mes y `documentos_usados`, lo
    usado en el mes en curso."""

    plan_id: UUID | None
    plan_nombre: str | None
    max_cajas: int | None
    max_sedes: int | None
    mes_inicio: date
    # Dia en que vuelve a empezar el cupo; None si el plan termina antes.
    mes_renueva: date | None
    bolsas_disponibles: int
    # Lo que queda del mes mas las bolsas.
    documentos_disponibles: int


class CambioPlanResponse(SuscripcionResponse):
    # Factura automatica de la venta; None si el cambio no fue una venta.
    factura: FacturaVentaResponse | None = None


def suscripcion_activa_de(empresa, producto: str):
    """La suscripcion activa de un producto, de las ya cargadas en `empresa`."""
    return next((s for s in empresa.suscripciones if s.estado == "activa" and s.producto == producto), None)


class EmpresaDetailResponse(BaseModel):
    id: str
    razon_social: str
    nombre_comercial: str | None
    numero_identificacion: str
    digito_verificacion: str
    direccion: str | None
    departamento: str | None
    municipio: str | None
    regimen: str | None
    regimen_fiscal: str | None
    tipo_organizacion: str | None
    telefono: str | None
    correo_electronico: str | None
    notificacion_correo: bool
    tiene_logo: bool = False
    mostrar_logo: bool = False
    id_alegra: str | None
    estado: str
    creado: datetime
    # Paquete de Documentos.
    suscripcion: SuscripcionResponse | None = None
    punto_venta: SuscripcionPuntoVentaResponse | None = None
    control_credito: bool = False
    # Nombre del usuario de acceso; None = la empresa no tiene (vino del sync
    # con Alegra) y todavia no puede iniciar sesion.
    usuario_nombre: str | None = None

    @staticmethod
    def from_empresa(
        empresa, documentos_usados: int | None = None, usuario_nombre: str | None = None,
        punto_venta: SuscripcionPuntoVentaResponse | None = None,
    ) -> "EmpresaDetailResponse":
        """`documentos_usados` es el conteo real ya calculado por el llamador
        (SuscripcionService.contar_documentos_usados, capa application -- este
        modulo de dominio no debe depender de ella) -- si no se pasa, cae al
        valor crudo de la columna (legacy, casi siempre desactualizado)."""
        activa = suscripcion_activa_de(empresa, PRODUCTO_DOCUMENTOS)
        suscripcion_response = None
        if activa:
            usados = documentos_usados if documentos_usados is not None else activa.documentos_usados
            hoy = hoy_colombia()
            suscripcion_response = SuscripcionResponse(
                max_documentos=activa.max_documentos,
                documentos_usados=usados,
                fecha_inicio=activa.fecha_inicio,
                fecha_fin=activa.fecha_fin,
                estado=activa.estado,
                estado_plan=calcular_estado_plan(activa.fecha_fin, activa.max_documentos, usados, hoy),
                dias_para_vencer=(activa.fecha_fin - hoy).days,
            )
        return EmpresaDetailResponse(
            id=str(empresa.id),
            razon_social=empresa.razon_social,
            nombre_comercial=empresa.nombre_comercial,
            numero_identificacion=empresa.numero_identificacion,
            digito_verificacion=empresa.digito_verificacion,
            direccion=empresa.direccion,
            departamento=empresa.departamento,
            municipio=empresa.municipio,
            regimen=empresa.regimen,
            regimen_fiscal=empresa.regimen_fiscal,
            tipo_organizacion=empresa.tipo_organizacion,
            telefono=empresa.telefono,
            correo_electronico=empresa.correo_electronico,
            notificacion_correo=empresa.notificacion_correo,
            # logo_mime y no logo: la columna de bytes es deferred y no se
            # carga solo para saber si existe.
            tiene_logo=empresa.logo_mime is not None,
            mostrar_logo=bool(empresa.mostrar_logo),
            id_alegra=empresa.id_alegra,
            estado=empresa.estado,
            creado=empresa.creado,
            suscripcion=suscripcion_response,
            punto_venta=punto_venta,
            control_credito=empresa.control_credito,
            usuario_nombre=usuario_nombre,
        )


class ActualizarEmpresaRequest(BaseModel):
    razon_social: str
    nombre_comercial: str | None = None
    direccion: str | None = None
    departamento: str | None = None
    municipio: str | None = None
    regimen: str | None = None
    regimen_fiscal: str | None = None
    tipo_organizacion: str | None = None
    telefono: str | None = None
    # None = no tocar (clientes que no conocen el campo no lo borran). Es a la
    # vez el correo de la empresa y el login de su usuario -- cambia ambos.
    correo_electronico: EmailStr | None = None
    notificacion_correo: bool = True
    estado: str = "activo"
    # None = no tocar. Si la empresa ya tiene usuario, lo renombra; si no lo
    # tiene (llego del sync con Alegra), se le crea con este nombre y se le
    # manda la invitacion con clave temporal.
    nombre_usuario: str | None = None

    @field_validator("nombre_usuario")
    @classmethod
    def nombre_usuario_valido(cls, v: str | None) -> str | None:
        return _nombre_usuario_valido(v) if v is not None else None

    @field_validator("regimen_fiscal")
    @classmethod
    def regimen_fiscal_valido(cls, v: str | None) -> str | None:
        return _regimen_fiscal_valido(v)

    @field_validator("razon_social")
    @classmethod
    def razon_social_no_vacia(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("La razon social es obligatoria.")
        return v

    @field_validator("correo_electronico")
    @classmethod
    def correo_minusculas(cls, v: str | None) -> str | None:
        return v.lower() if v is not None else None

    @field_validator("estado")
    @classmethod
    def estado_valido(cls, v: str) -> str:
        if v not in ("activo", "inactivo"):
            raise ValueError("El estado debe ser 'activo' o 'inactivo'.")
        return v


class ActualizarDatosContactoRequest(BaseModel):
    """Subconjunto de campos que el propio tenant puede editar -- el resto
    (razon social, NIT, correo) son de solo lectura para el tenant, los
    administra staff desde apps/admin (el correo, con ActualizarEmpresaRequest)."""

    nombre_comercial: str | None = None
    telefono: str | None = None
    direccion: str | None = None
    # None = no tocar (clientes que no conocen el campo no lo apagan).
    mostrar_logo: bool | None = None

    @field_validator("nombre_comercial", "telefono", "direccion")
    @classmethod
    def normalizar(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip()
        return v or None


class SubirLogoRequest(BaseModel):
    """`imagen` es un data URL (`data:image/png;base64,...`), validado y
    decodificado en core/logo_empresa.decodificar_logo."""

    imagen: str


class LogoEmpresaResponse(BaseModel):
    data_url: str | None


class TipoCambioPlan(StrEnum):
    # Paquete nuevo: es venta y el contador arranca en cero en ese momento.
    RENOVACION = "renovacion"
    # Mas documentos en el paquete vigente: es venta, el contador sigue.
    AMPLIACION = "ampliacion"
    # Arreglar un dato mal escrito: ni venta, ni factura, ni reinicio.
    CORRECCION = "correccion"


class CambiarPlanRequest(BaseModel):
    # Sin tipo (empresa sin plan) es venta si cambia la cantidad o el inicio.
    tipo: TipoCambioPlan | None = None
    max_documentos: int
    fecha_inicio: date
    fecha_fin: date
    # Precio de venta del paquete (COP). Si se omite, se usa el de la
    # calculadora. Solo se registra cuando el paquete realmente cambia.
    precio: float | None = None

    @field_validator("precio")
    @classmethod
    def precio_no_negativo(cls, v: float | None) -> float | None:
        if v is not None and v < 0:
            raise ValueError("precio no puede ser negativo.")
        return v

    @field_validator("max_documentos")
    @classmethod
    def max_documentos_positivo(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("max_documentos debe ser mayor a 0.")
        return v

    @model_validator(mode="after")
    def fechas_coherentes(self) -> "CambiarPlanRequest":
        if self.fecha_fin <= self.fecha_inicio:
            raise ValueError("fecha_fin debe ser posterior a fecha_inicio.")
        return self
