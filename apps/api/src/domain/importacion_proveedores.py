"""Que trae el Excel de la importacion masiva de proveedores. Las reglas para
leer cada fila estan en importacion_terceros; aqui solo se agrega la ubicacion
(departamento y municipio), que se usa en el Documento Soporte."""

from collections import defaultdict
from dataclasses import dataclass
from functools import cached_property

from src.core.lector_excel import normalizar_texto
from src.domain.importacion_terceros import CatalogosTercero, EsquemaImportacion, buscar_codigo, sin_ceros
from src.domain.proveedor import CrearProveedorRequest

# Mismos datos que pide el formulario de proveedores.
COLUMNAS_PLANTILLA = {
    "tipo_identificacion": "Tipo identificación *",
    "numero_identificacion": "Número identificación *",
    "digito_verificacion": "DV",
    "nombre": "Nombre o razón social *",
    "correo_electronico": "Correo *",
    "telefono": "Teléfono",
    "tipo_organizacion": "Tipo organización",
    "direccion": "Dirección",
    "departamento": "Departamento",
    "municipio": "Municipio",
}

ESQUEMA_PROVEEDORES = EsquemaImportacion(
    plural="proveedores",
    hoja="Proveedores",
    columnas_plantilla=COLUMNAS_PLANTILLA,
    crear_request=CrearProveedorRequest,
    variantes={"ciudad": "municipio"},
)

ALIAS_DEPARTAMENTO = {"bogota dc": "11", "bogota, dc": "11", "valle": "76"}
ALIAS_MUNICIPIO = {"bogota": "11001", "bogota dc": "11001", "bogota, dc": "11001"}


@dataclass(frozen=True)
class Municipio:
    codigo: str
    nombre: str
    departamento: str


@dataclass(frozen=True)
class CatalogosProveedor(CatalogosTercero):
    """Listas de la DIAN que usa un proveedor."""

    tipos_identificacion: dict[str, str]
    tipos_organizacion: dict[str, str]
    departamentos: dict[str, str]
    municipios: tuple[Municipio, ...]

    def por_campo(self) -> dict[str, dict[str, str]]:
        return {
            **self._listas_simples(),
            "departamento": self.departamentos,
            # Con el departamento al lado: hay municipios con el mismo nombre.
            "municipio": {
                m.codigo: f"{m.nombre} ({self.departamentos.get(m.departamento, m.departamento)})"
                for m in self.municipios
            },
        }

    def traducir(self, valores: dict[str, str], esquema: EsquemaImportacion) -> list[str]:
        errores = self._traducir_listas(valores, esquema, self._listas_simples())
        if error := self._traducir_ubicacion(valores, esquema):
            errores.append(error)
        return errores

    def _listas_simples(self) -> dict[str, dict[str, str]]:
        return {"tipo_identificacion": self.tipos_identificacion, "tipo_organizacion": self.tipos_organizacion}

    def _traducir_ubicacion(self, valores: dict[str, str], esquema: EsquemaImportacion) -> str | None:
        """El municipio alcanza para saber el departamento. Si vienen los dos,
        deben coincidir. Devuelve el error, si hay."""
        departamento = None
        if valores["departamento"]:
            departamento = buscar_codigo(valores["departamento"], self.departamentos, ALIAS_DEPARTAMENTO)
            if departamento is None:
                return esquema.no_esta_en_la_lista("departamento", valores["departamento"])
            valores["departamento"] = departamento
        texto = valores["municipio"]
        if not texto:
            return None

        candidatos = self._buscar_municipios(texto)
        if not candidatos:
            return esquema.no_esta_en_la_lista("municipio", texto)
        if departamento is not None:
            candidatos = [m for m in candidatos if m.departamento == departamento]
            if not candidatos:
                return f'El municipio "{texto[:60]}" no es de {self.departamentos[departamento]}.'
        if len(candidatos) > 1:
            return f'Hay varios municipios llamados "{texto[:60]}". Escribe también el departamento.'
        valores["municipio"] = candidatos[0].codigo
        valores["departamento"] = candidatos[0].departamento
        return None

    def _buscar_municipios(self, texto: str) -> list[Municipio]:
        """Acepta el codigo, la opcion de la plantilla o el nombre."""
        for candidato in (texto, texto.split(" - ")[0]):
            if municipio := self._municipios_por_codigo.get(sin_ceros(candidato)):
                return [municipio]
        buscado = normalizar_texto(texto)
        if encontrados := self._municipios_por_nombre.get(buscado):
            return encontrados
        municipio = self._municipios_por_codigo.get(ALIAS_MUNICIPIO.get(buscado.replace(".", ""), ""))
        return [municipio] if municipio else []

    # Son mas de 1.100 municipios: se indexan una vez, no por cada fila.
    @cached_property
    def _municipios_por_codigo(self) -> dict[str, Municipio]:
        return {sin_ceros(m.codigo): m for m in self.municipios}

    @cached_property
    def _municipios_por_nombre(self) -> dict[str, list[Municipio]]:
        indice: dict[str, list[Municipio]] = defaultdict(list)
        for m in self.municipios:
            indice[normalizar_texto(m.nombre)].append(m)
        return dict(indice)
