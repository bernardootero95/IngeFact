import base64
import uuid
from dataclasses import dataclass
from io import BytesIO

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
from src.core.nit import nit_check_digit
from src.domain.cliente import CrearClienteRequest
from src.domain.importacion_clientes import (
    COLUMNAS,
    COLUMNAS_OBLIGATORIAS,
    COLUMNAS_PLANTILLA,
    HOJA_CLIENTES,
    MAX_CLIENTES_POR_ARCHIVO,
    MENSAJES,
    ArchivoClientesRequest,
    CatalogosCliente,
    ClienteDeArchivoResponse,
    FilaConErrorResponse,
    ResultadoImportacionResponse,
    RevisionImportacionResponse,
    interpretar_fila,
)
from src.infrastructure.db.models import REFERENCE_TABLE_MODELS, Cliente

TAMANO_LOTE_INSERCION = 500

ANCHOS_PLANTILLA = {"nombre": 40, "correo_electronico": 32}
INSTRUCCIONES = (
    'Escribe un cliente por fila en la hoja "Clientes". No cambies los títulos de la primera fila.',
    "Las columnas con * son obligatorias.",
    "En las columnas con lista, elige una de las opciones.",
    "Escribe el NIT sin puntos. Si dejas el DV vacío, lo calculamos.",
    f"Cada archivo puede tener hasta {MAX_CLIENTES_POR_ARCHIVO} clientes.",
    "Los clientes que ya tienes registrados no se modifican.",
)
EJEMPLO = {
    "tipo_identificacion": "31 - NIT",
    "numero_identificacion": "900123456",
    "digito_verificacion": nit_check_digit("900123456"),
    "nombre": "Comercializadora Ejemplo S.A.S.",
    "correo_electronico": "facturas@ejemplo.com",
    "telefono": "3001234567",
    "regimen_fiscal": "48 - Responsable de IVA",
}


@dataclass(frozen=True)
class _Lectura:
    total_filas: int
    nuevos: list[tuple[int, CrearClienteRequest]]
    existentes: int
    con_error: list[FilaConErrorResponse]


class ImportacionClientesService:
    """Carga masiva de clientes desde Excel: plantilla, revision (no guarda
    nada) e importacion. Al importar se vuelve a leer el archivo, asi que no
    se confia en lo que el navegador diga que ya se reviso."""

    def __init__(self, db: Session):
        self.db = db

    # --- Plantilla ----------------------------------------------------------

    def plantilla(self) -> bytes:
        catalogos = self._catalogos().por_campo()
        libro = Workbook()
        hoja = libro.active
        hoja.title = HOJA_CLIENTES
        self._escribir_instrucciones(libro.create_sheet("Instrucciones"))
        listas = libro.create_sheet("Listas")

        hoja.append(list(COLUMNAS_PLANTILLA.values()))
        hoja.freeze_panes = "A2"
        for i, (campo, titulo) in enumerate(COLUMNAS_PLANTILLA.items(), start=1):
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

    @staticmethod
    def _escribir_instrucciones(hoja) -> None:
        hoja.column_dimensions["A"].width = 100
        hoja.append(["Cómo llenar la plantilla"])
        for paso in INSTRUCCIONES:
            hoja.append([paso])
            hoja.cell(hoja.max_row, 1).alignment = Alignment(wrap_text=True, vertical="top")
        hoja.append(["Ejemplo"])
        hoja.cell(hoja.max_row, 1).font = Font(bold=True)
        for campo, valor in EJEMPLO.items():
            hoja.append([f"{COLUMNAS_PLANTILLA[campo].rstrip(' *')}: {valor}"])
        hoja["A1"].font = Font(bold=True, size=14)

    @staticmethod
    def _agregar_lista(hoja, listas, letra: str, campo: str, catalogo: dict[str, str]) -> None:
        listas[f"{letra}1"] = COLUMNAS_PLANTILLA[campo].rstrip(" *")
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
        validacion.add(f"{letra}2:{letra}{MAX_CLIENTES_POR_ARCHIVO + 1}")
        hoja.add_data_validation(validacion)

    # --- Revision e importacion ---------------------------------------------

    def revisar(self, empresa_id: uuid.UUID, data: ArchivoClientesRequest) -> RevisionImportacionResponse:
        lectura = self._leer(empresa_id, data)
        return RevisionImportacionResponse(
            total_filas=lectura.total_filas,
            nuevos=[
                ClienteDeArchivoResponse(
                    fila=fila,
                    numero_identificacion=c.numero_identificacion,
                    nombre=c.nombre,
                    correo_electronico=c.correo_electronico,
                )
                for fila, c in lectura.nuevos
            ],
            existentes=lectura.existentes,
            con_error=lectura.con_error,
        )

    def importar(self, empresa_id: uuid.UUID, data: ArchivoClientesRequest) -> ResultadoImportacionResponse:
        """Guarda las filas correctas en una sola transaccion. Subir dos veces
        el mismo archivo es seguro: los ya registrados se omiten."""
        lectura = self._leer(empresa_id, data)
        importados = 0
        for inicio in range(0, len(lectura.nuevos), TAMANO_LOTE_INSERCION):
            lote = [
                {"id": uuid.uuid4(), "empresa_id": empresa_id, "estado": "activo", **cliente.model_dump()}
                for _, cliente in lectura.nuevos[inicio : inicio + TAMANO_LOTE_INSERCION]
            ]
            # ON CONFLICT: si alguien registra el mismo documento mientras
            # tanto, esa fila se omite en vez de tumbar toda la importacion.
            guardados = self.db.execute(
                insert(Cliente)
                .values(lote)
                .on_conflict_do_nothing(
                    index_elements=["empresa_id", "numero_identificacion"], index_where=text("eliminado IS NULL")
                )
                .returning(Cliente.id)
            ).all()
            importados += len(guardados)
        self.db.commit()
        return ResultadoImportacionResponse(
            importados=importados,
            existentes=lectura.existentes + len(lectura.nuevos) - importados,
            con_error=lectura.con_error,
        )

    def _leer(self, empresa_id: uuid.UUID, data: ArchivoClientesRequest) -> _Lectura:
        filas = self._filas_del_archivo(data)
        catalogos = self._catalogos()
        registrados = self._numeros_registrados(empresa_id)
        nuevos: list[tuple[int, CrearClienteRequest]] = []
        con_error: list[FilaConErrorResponse] = []
        existentes = 0
        fila_por_numero: dict[str, int] = {}
        for fila in filas:
            valores, cliente, errores = interpretar_fila(fila.valores, catalogos)
            numero = valores["numero_identificacion"]
            if numero in registrados:
                existentes += 1
                continue
            if cliente is not None and numero in fila_por_numero:
                errores = [f"Está repetido: tiene el mismo número de la fila {fila_por_numero[numero]}."]
            if errores:
                con_error.append(
                    FilaConErrorResponse(
                        fila=fila.numero, numero_identificacion=numero, nombre=valores["nombre"], errores=errores
                    )
                )
                continue
            fila_por_numero[numero] = fila.numero
            nuevos.append((fila.numero, cliente))
        return _Lectura(len(filas), nuevos, existentes, con_error)

    @staticmethod
    def _filas_del_archivo(data: ArchivoClientesRequest):
        try:
            contenido = base64.b64decode(data.contenido_base64, validate=True)
        except ValueError as exc:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY, "No se pudo leer el archivo. Vuelve a subirlo."
            ) from exc
        try:
            filas = leer_tabla_excel(
                contenido,
                columnas=COLUMNAS,
                obligatorias=COLUMNAS_OBLIGATORIAS,
                mensajes=MENSAJES,
                max_filas=MAX_CLIENTES_POR_ARCHIVO,
                hoja_preferida=HOJA_CLIENTES,
            )
        except ExcelInvalido as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
        if not filas:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY, "El archivo no tiene clientes. Escríbelos debajo de los títulos."
            )
        return filas

    def _numeros_registrados(self, empresa_id: uuid.UUID) -> set[str]:
        return set(
            self.db.execute(
                select(Cliente.numero_identificacion).where(
                    Cliente.empresa_id == empresa_id, Cliente.eliminado.is_(None)
                )
            ).scalars()
        )

    def _catalogos(self) -> CatalogosCliente:
        def opciones(tabla: str) -> dict[str, str]:
            modelo = REFERENCE_TABLE_MODELS[tabla]
            filas = self.db.execute(
                select(modelo.code, modelo.value)
                .where(modelo.eliminado.is_(None), modelo.estado == "activo")
                .order_by(modelo.code)
            )
            return {codigo: nombre for codigo, nombre in filas}

        return CatalogosCliente(
            tipos_identificacion=opciones("tipos_identificacion"),
            tipos_organizacion=opciones("tipos_organizacion"),
            responsabilidades_fiscales=opciones("responsabilidades_fiscales"),
            tributos=opciones("tributos"),
        )
