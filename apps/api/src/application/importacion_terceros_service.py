import base64
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass
from io import BytesIO
from typing import Any, ClassVar

from fastapi import HTTPException, status
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from src.application.exportacion_service import ENCABEZADO_FILL, ENCABEZADO_FONT
from src.core.lector_excel import ExcelInvalido, leer_tabla_excel
from src.domain.importacion_terceros import (
    MAX_FILAS_POR_ARCHIVO,
    ArchivoTercerosRequest,
    CatalogosTercero,
    EsquemaImportacion,
    FilaConErrorResponse,
    ResultadoImportacionResponse,
    RevisionImportacionResponse,
    TerceroDeArchivoResponse,
    interpretar_fila,
)
from src.infrastructure.db.models import REFERENCE_TABLE_MODELS

TAMANO_LOTE_INSERCION = 500

ANCHOS_PLANTILLA = {"nombre": 40, "correo_electronico": 32, "direccion": 36, "departamento": 24, "municipio": 36}


@dataclass(frozen=True)
class _Lectura:
    total_filas: int
    nuevos: list[tuple[int, Any]]
    existentes: int
    con_error: list[FilaConErrorResponse]


class ImportacionTercerosService(ABC):
    """Carga masiva de terceros desde Excel: plantilla, revision (no guarda
    nada) e importacion. Al importar se vuelve a leer el archivo, asi que no
    se confia en lo que el navegador diga que ya se reviso.

    Cada tipo de tercero define su esquema, su tabla y sus listas. La tabla
    debe tener el indice unico parcial (empresa_id, numero_identificacion)."""

    esquema: ClassVar[EsquemaImportacion]
    modelo: ClassVar[type]
    instrucciones: ClassVar[tuple[str, ...]]
    ejemplo: ClassVar[dict[str, str]]

    def __init__(self, db: Session):
        self.db = db

    @abstractmethod
    def _catalogos(self) -> CatalogosTercero: ...

    # --- Plantilla ----------------------------------------------------------

    def plantilla(self) -> bytes:
        catalogos = self._catalogos().por_campo()
        libro = Workbook()
        hoja = libro.active
        hoja.title = self.esquema.hoja
        self._escribir_instrucciones(libro.create_sheet("Instrucciones"))
        listas = libro.create_sheet("Listas")

        hoja.append(list(self.esquema.columnas_plantilla.values()))
        hoja.freeze_panes = "A2"
        for i, (campo, titulo) in enumerate(self.esquema.columnas_plantilla.items(), start=1):
            letra = get_column_letter(i)
            hoja[f"{letra}1"].font = ENCABEZADO_FONT
            hoja[f"{letra}1"].fill = ENCABEZADO_FILL
            hoja.column_dimensions[letra].width = ANCHOS_PLANTILLA.get(campo, max(len(titulo) + 4, 12))
            # Texto, para que Excel no quite ceros ni use notacion cientifica.
            hoja.column_dimensions[letra].number_format = "@"
            if catalogos.get(campo):
                self._agregar_lista(hoja, listas, letra, campo, catalogos[campo])

        salida = BytesIO()
        libro.save(salida)
        return salida.getvalue()

    def _escribir_instrucciones(self, hoja) -> None:
        hoja.column_dimensions["A"].width = 100
        hoja.append(["Cómo llenar la plantilla"])
        for paso in self.instrucciones:
            hoja.append([paso])
            hoja.cell(hoja.max_row, 1).alignment = Alignment(wrap_text=True, vertical="top")
        hoja.append(["Ejemplo"])
        hoja.cell(hoja.max_row, 1).font = Font(bold=True)
        for campo, valor in self.ejemplo.items():
            hoja.append([f"{self.esquema.titulo(campo)}: {valor}"])
        hoja["A1"].font = Font(bold=True, size=14)

    def _agregar_lista(self, hoja, listas, letra: str, campo: str, catalogo: dict[str, str]) -> None:
        listas[f"{letra}1"] = self.esquema.titulo(campo)
        listas[f"{letra}1"].font = Font(bold=True)
        listas.column_dimensions[letra].width = 36
        for fila, (codigo, nombre) in enumerate(catalogo.items(), start=2):
            listas[f"{letra}{fila}"] = f"{codigo} - {nombre}"
        # showErrorMessage=False: la lista ayuda, pero se puede escribir el
        # codigo o el nombre; lo que no exista se avisa en la revision.
        validacion = DataValidation(
            type="list",
            formula1=f"Listas!${letra}$2:${letra}${len(catalogo) + 1}",
            allow_blank=True,
            showErrorMessage=False,
        )
        validacion.add(f"{letra}2:{letra}{MAX_FILAS_POR_ARCHIVO + 1}")
        hoja.add_data_validation(validacion)

    # --- Revision e importacion ---------------------------------------------

    def revisar(self, empresa_id: uuid.UUID, data: ArchivoTercerosRequest) -> RevisionImportacionResponse:
        lectura = self._leer(empresa_id, data)
        return RevisionImportacionResponse(
            total_filas=lectura.total_filas,
            nuevos=[
                TerceroDeArchivoResponse(
                    fila=fila,
                    numero_identificacion=t.numero_identificacion,
                    nombre=t.nombre,
                    correo_electronico=t.correo_electronico,
                )
                for fila, t in lectura.nuevos
            ],
            existentes=lectura.existentes,
            con_error=lectura.con_error,
        )

    def importar(self, empresa_id: uuid.UUID, data: ArchivoTercerosRequest) -> ResultadoImportacionResponse:
        """Guarda las filas correctas en una sola transaccion. Subir dos veces
        el mismo archivo es seguro: los ya registrados se omiten."""
        lectura = self._leer(empresa_id, data)
        importados = 0
        for inicio in range(0, len(lectura.nuevos), TAMANO_LOTE_INSERCION):
            lote = [
                {"id": uuid.uuid4(), "empresa_id": empresa_id, "estado": "activo", **tercero.model_dump()}
                for _, tercero in lectura.nuevos[inicio : inicio + TAMANO_LOTE_INSERCION]
            ]
            # ON CONFLICT: si alguien registra el mismo documento mientras
            # tanto, esa fila se omite en vez de tumbar toda la importacion.
            guardados = self.db.execute(
                insert(self.modelo)
                .values(lote)
                .on_conflict_do_nothing(
                    index_elements=["empresa_id", "numero_identificacion"], index_where=text("eliminado IS NULL")
                )
                .returning(self.modelo.id)
            ).all()
            importados += len(guardados)
        self.db.commit()
        return ResultadoImportacionResponse(
            importados=importados,
            existentes=lectura.existentes + len(lectura.nuevos) - importados,
            con_error=lectura.con_error,
        )

    def _leer(self, empresa_id: uuid.UUID, data: ArchivoTercerosRequest) -> _Lectura:
        filas = self._filas_del_archivo(data)
        catalogos = self._catalogos()
        registrados = self._numeros_registrados(empresa_id)
        nuevos: list[tuple[int, Any]] = []
        con_error: list[FilaConErrorResponse] = []
        existentes = 0
        fila_por_numero: dict[str, int] = {}
        for fila in filas:
            valores, tercero, errores = interpretar_fila(fila.valores, catalogos, self.esquema)
            numero = valores["numero_identificacion"]
            if numero in registrados:
                existentes += 1
                continue
            if tercero is not None and numero in fila_por_numero:
                errores = [f"Está repetido: tiene el mismo número de la fila {fila_por_numero[numero]}."]
            if errores:
                con_error.append(
                    FilaConErrorResponse(
                        fila=fila.numero, numero_identificacion=numero, nombre=valores["nombre"], errores=errores
                    )
                )
                continue
            fila_por_numero[numero] = fila.numero
            nuevos.append((fila.numero, tercero))
        return _Lectura(len(filas), nuevos, existentes, con_error)

    def _filas_del_archivo(self, data: ArchivoTercerosRequest):
        try:
            contenido = base64.b64decode(data.contenido_base64, validate=True)
        except ValueError as exc:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY, "No se pudo leer el archivo. Vuelve a subirlo."
            ) from exc
        try:
            filas = leer_tabla_excel(
                contenido,
                columnas=self.esquema.columnas,
                obligatorias=self.esquema.obligatorias,
                mensajes=self.esquema.mensajes,
                max_filas=MAX_FILAS_POR_ARCHIVO,
                hoja_preferida=self.esquema.hoja,
            )
        except ExcelInvalido as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
        if not filas:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                f"El archivo no tiene {self.esquema.plural}. Escríbelos debajo de los títulos.",
            )
        return filas

    def _numeros_registrados(self, empresa_id: uuid.UUID) -> set[str]:
        return set(
            self.db.execute(
                select(self.modelo.numero_identificacion).where(
                    self.modelo.empresa_id == empresa_id, self.modelo.eliminado.is_(None)
                )
            ).scalars()
        )

    def _registros_activos(self, tabla: str) -> list:
        modelo = REFERENCE_TABLE_MODELS[tabla]
        return list(
            self.db.execute(
                select(modelo).where(modelo.eliminado.is_(None), modelo.estado == "activo").order_by(modelo.code)
            ).scalars()
        )

    def _opciones(self, tabla: str) -> dict[str, str]:
        return {registro.code: registro.value for registro in self._registros_activos(tabla)}
