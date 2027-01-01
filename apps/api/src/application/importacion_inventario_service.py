import base64
import uuid
from dataclasses import dataclass, field
from io import BytesIO

from fastapi import HTTPException, status
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from src.application.exportacion_service import ENCABEZADO_FILL, ENCABEZADO_FONT
from src.application.inventario_service import InventarioService
from src.application.suscripcion_service import verificar_plan_vigente
from src.core.lector_excel import ExcelInvalido, FilaExcel, leer_tabla_excel
from src.domain.importacion_inventario import (
    COLUMNAS,
    COLUMNAS_PLANTILLA,
    HOJA_INVENTARIO,
    MAX_FILAS_INVENTARIO,
    MENSAJES,
    OBLIGATORIAS,
    ExistenciaDeArchivo,
    FilaInventarioConError,
    ResultadoInventarioResponse,
    RevisionInventarioResponse,
    interpretar_fila,
)
from src.domain.importacion_terceros import ArchivoTercerosRequest
from src.domain.inventario import IniciarExistenciaRequest
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import Existencia, Producto

ANCHOS = {"codigo": 20, "nombre": 44}
INSTRUCCIONES = (
    "La hoja Existencias ya trae tus productos que todavía no manejan existencias.",
    "Escribe cuántas unidades tienes hoy y cuánto te costó cada una. Usa la misma unidad en la que vendes el producto.",
    "«Avisar cuando queden» es opcional: es la cantidad desde la que verás el aviso de que se está agotando.",
    "Los productos que dejes sin existencia ni costo se omiten. Puedes llenarlos después y volver a subir el archivo.",
    "No cambies los códigos: así reconocemos cada producto.",
)


@dataclass
class _Lectura:
    total_filas: int
    nuevos: list[tuple[int, Producto, IniciarExistenciaRequest]] = field(default_factory=list)
    existentes: int = 0
    sin_llenar: int = 0
    con_error: list[FilaInventarioConError] = field(default_factory=list)


class ImportacionInventarioService:
    """Existencias iniciales desde Excel: plantilla con los productos,
    revision (no guarda nada) e importacion, que vuelve a leer el archivo."""

    def __init__(self, db: Session):
        self.db = db

    def plantilla(self, empresa_id: uuid.UUID) -> bytes:
        libro = Workbook()
        hoja = libro.active
        hoja.title = HOJA_INVENTARIO
        hoja.append(list(COLUMNAS_PLANTILLA.values()))
        hoja.freeze_panes = "A2"
        for i, (campo, titulo) in enumerate(COLUMNAS_PLANTILLA.items(), start=1):
            celda = hoja.cell(1, i)
            celda.font, celda.fill = ENCABEZADO_FONT, ENCABEZADO_FILL
            hoja.column_dimensions[get_column_letter(i)].width = ANCHOS.get(campo, len(titulo) + 6)
        for fila, producto in enumerate(self._sin_control(empresa_id), start=2):
            for columna, valor in ((1, producto.codigo), (2, producto.nombre)):
                celda = hoja.cell(fila, columna, valor)
                # Texto siempre: conserva los ceros y nunca se ejecuta como formula.
                celda.data_type = "s"
                celda.number_format = "@"
        ayuda = libro.create_sheet("Instrucciones")
        ayuda.column_dimensions["A"].width = 100
        ayuda.append(["Cómo llenar la plantilla"])
        ayuda["A1"].font = Font(bold=True, size=14)
        for paso in INSTRUCCIONES:
            ayuda.append([paso])
            ayuda.cell(ayuda.max_row, 1).alignment = Alignment(wrap_text=True, vertical="top")
        salida = BytesIO()
        libro.save(salida)
        return salida.getvalue()

    def _sin_control(self, empresa_id: uuid.UUID) -> list[Producto]:
        return list(
            self.db.execute(
                select(Producto)
                .outerjoin(Existencia, and_(Existencia.producto_id == Producto.id, Existencia.activa))
                .where(
                    Producto.empresa_id == empresa_id,
                    Producto.eliminado.is_(None),
                    Producto.tipo == "bien",
                    Existencia.producto_id.is_(None),
                )
                .order_by(func.lower(Producto.nombre))
                .limit(MAX_FILAS_INVENTARIO)
            ).scalars()
        )

    def revisar(self, empresa_id: uuid.UUID, data: ArchivoTercerosRequest) -> RevisionInventarioResponse:
        lectura = self._leer(empresa_id, data)
        return RevisionInventarioResponse(
            total_filas=lectura.total_filas,
            nuevos=[
                ExistenciaDeArchivo(
                    fila=fila,
                    codigo=producto.codigo,
                    nombre=producto.nombre,
                    cantidad=float(datos.cantidad),
                    costo_unitario=float(datos.costo_unitario),
                    minima=float(datos.minima) if datos.minima is not None else None,
                )
                for fila, producto, datos in lectura.nuevos
            ],
            valor_total=round(float(sum(d.cantidad * d.costo_unitario for _, _, d in lectura.nuevos)), 2),
            existentes=lectura.existentes,
            sin_llenar=lectura.sin_llenar,
            con_error=lectura.con_error,
        )

    def importar(
        self, empresa_id: uuid.UUID, data: ArchivoTercerosRequest, usuario_id: uuid.UUID
    ) -> ResultadoInventarioResponse:
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        lectura = self._leer(empresa_id, data)
        if lectura.nuevos:
            InventarioService(self.db).iniciar_varios(
                empresa_id, [(producto.id, datos) for _, producto, datos in lectura.nuevos], usuario_id
            )
            self.db.commit()
        return ResultadoInventarioResponse(
            importados=len(lectura.nuevos),
            existentes=lectura.existentes,
            sin_llenar=lectura.sin_llenar,
            con_error=lectura.con_error,
        )

    def _leer(self, empresa_id: uuid.UUID, data: ArchivoTercerosRequest) -> _Lectura:
        filas = self._filas(data)
        productos = {
            producto.codigo: (producto, existencia is not None)
            for producto, existencia in self.db.execute(
                select(Producto, Existencia)
                .outerjoin(Existencia, and_(Existencia.producto_id == Producto.id, Existencia.activa))
                .where(Producto.empresa_id == empresa_id, Producto.eliminado.is_(None))
            )
        }
        lectura = _Lectura(len(filas))
        fila_por_codigo: dict[str, int] = {}
        for cruda in filas:
            fila = interpretar_fila(cruda.valores)
            producto, controlado = productos.get(fila.codigo, (None, False))
            if controlado:
                lectura.existentes += 1
                continue
            if fila.vacia:
                lectura.sin_llenar += 1
                continue
            errores = fila.errores or self._problema(fila.codigo, producto, fila_por_codigo)
            if errores:
                lectura.con_error.append(
                    FilaInventarioConError(
                        fila=cruda.numero, codigo=fila.codigo, nombre=fila.nombre, errores=errores
                    )
                )
                continue
            fila_por_codigo[fila.codigo] = cruda.numero
            lectura.nuevos.append((cruda.numero, producto, fila.datos))
        return lectura

    @staticmethod
    def _problema(codigo: str, producto: Producto | None, fila_por_codigo: dict[str, int]) -> list[str]:
        if producto is None:
            return ["No tienes un producto con ese código."]
        if producto.tipo != "bien":
            return ["Es un servicio: no maneja existencias."]
        if codigo in fila_por_codigo:
            return [f"Está repetido: tiene el mismo código de la fila {fila_por_codigo[codigo]}."]
        return []

    @staticmethod
    def _filas(data: ArchivoTercerosRequest) -> list[FilaExcel]:
        try:
            contenido = base64.b64decode(data.contenido_base64, validate=True)
            filas = leer_tabla_excel(
                contenido,
                columnas=COLUMNAS,
                obligatorias=OBLIGATORIAS,
                mensajes=MENSAJES,
                max_filas=MAX_FILAS_INVENTARIO,
                hoja_preferida=HOJA_INVENTARIO,
            )
        except ExcelInvalido as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY, "No se pudo leer el archivo. Vuelve a subirlo."
            ) from exc
        if not filas:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "El archivo no tiene productos. Escríbelos debajo de los títulos.",
            )
        return filas
