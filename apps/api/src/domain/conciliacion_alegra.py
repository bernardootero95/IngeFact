import re
from datetime import datetime

from pydantic import BaseModel, Field, field_validator

PATRON_MES = re.compile(r"^(\d{4})-(0[1-9]|1[0-2])$")
MAX_MESES_HISTORICO = 36


class ResumenMesResponse(BaseModel):
    """Un mes calendario (hora de Colombia), en COP.

    - documentos: los que IngeFact registra como cobrables por Alegra.
    - alegra_*: lo que el admin escribio desde la factura de Alegra (None si
      aun no lo ha escrito); diferencia_* = Alegra - IngeFact.
    - costo_alegra: el valor real facturado si esta escrito; si no, el
      estimado con las tarifas de core/precio_paquete.py.
    - costo_servidor_cop: el real si esta escrito; si no, el estimado con la
      configuracion vigente (0 antes del mes de lanzamiento de IngeFact)."""

    mes: str
    documentos: int
    por_tipo: dict[str, int]
    documentos_cobrados_clientes: int
    paquetes_vendidos: int
    ingresos_paquetes: float
    costo_alegra_estimado: float
    costo_alegra: float
    costo_alegra_es_real: bool
    costo_servidor_cop: float
    costo_servidor_estimado: float
    costo_servidor_es_real: bool
    servidor_valor_facturado: float | None
    comision: float
    ganancia: float
    alegra_documentos_facturados: int | None
    alegra_valor_facturado: float | None
    diferencia_documentos: int | None
    diferencia_valor: float | None
    notas: str | None


class AcumuladoResponse(BaseModel):
    """Totales del periodo pedido. alegra_* y diferencia_* solo suman los
    meses con la factura de Alegra escrita (None si no hay ninguno)."""

    meses: int
    meses_conciliados: int
    documentos: int
    por_tipo: dict[str, int]
    documentos_cobrados_clientes: int
    paquetes_vendidos: int
    ingresos_paquetes: float
    costo_alegra_estimado: float
    costo_alegra: float
    costo_servidor_cop: float
    comision: float
    ganancia: float
    alegra_documentos_facturados: int | None
    alegra_valor_facturado: float | None
    diferencia_documentos: int | None
    diferencia_valor: float | None


class HistoricoResponse(BaseModel):
    meses: list[ResumenMesResponse]
    acumulado: AcumuladoResponse
    anios_disponibles: list[int]
    nombres_tipo: dict[str, str]


class EmpresaDocumentosResponse(BaseModel):
    empresa_id: str
    razon_social: str
    nit: str
    total: int
    por_tipo: dict[str, int]


class DocumentoAlegraResponse(BaseModel):
    tipo: str
    empresa_id: str
    razon_social: str
    nit: str
    fecha: datetime
    numero: str | None
    codigo_unico: str | None
    estado: str | None


class DetalleMesResponse(BaseModel):
    resumen: ResumenMesResponse
    por_empresa: list[EmpresaDocumentosResponse]
    documentos: list[DocumentoAlegraResponse]
    nombres_tipo: dict[str, str]


class GuardarConciliacionRequest(BaseModel):
    """Lo que dice la factura de Alegra del mes. Vacio = aun no se sabe."""

    documentos_facturados: int | None = Field(default=None, ge=0, le=10_000_000)
    valor_facturado: float | None = Field(default=None, ge=0, le=10_000_000_000)
    costo_servidor: float | None = Field(default=None, ge=0, le=10_000_000_000)
    notas: str | None = Field(default=None, max_length=1000)

    @field_validator("notas")
    @classmethod
    def _limpiar_notas(cls, v: str | None) -> str | None:
        v = (v or "").strip()
        return v or None
