from src.application.importacion_terceros_service import ImportacionTercerosService
from src.core.nit import nit_check_digit
from src.domain.importacion_proveedores import ESQUEMA_PROVEEDORES, CatalogosProveedor, Municipio
from src.domain.importacion_terceros import MAX_FILAS_POR_ARCHIVO
from src.infrastructure.db.models import Proveedor


class ImportacionProveedoresService(ImportacionTercerosService):
    esquema = ESQUEMA_PROVEEDORES
    modelo = Proveedor
    instrucciones = (
        'Escribe un proveedor por fila en la hoja "Proveedores". No cambies los títulos de la primera fila.',
        "Las columnas con * son obligatorias.",
        "En las columnas con lista, elige una de las opciones.",
        "Escribe el NIT sin puntos. Si dejas el DV vacío, lo calculamos.",
        "Si eliges el municipio, puedes dejar vacío el departamento.",
        "Para emitirles Documento Soporte, llena también tipo de organización, dirección y municipio. "
        "La DIAN no acepta cédula de ciudadanía en ese documento: usa el NIT.",
        f"Cada archivo puede tener hasta {MAX_FILAS_POR_ARCHIVO} proveedores.",
        "Los proveedores que ya tienes registrados no se modifican.",
    )
    ejemplo = {
        "tipo_identificacion": "31 - NIT",
        "numero_identificacion": "900123456",
        "digito_verificacion": nit_check_digit("900123456"),
        "nombre": "Papelería Ejemplo S.A.S.",
        "correo_electronico": "ventas@ejemplo.com",
        "telefono": "3001234567",
        "tipo_organizacion": "1 - Persona Jurídica y asimiladas",
        "direccion": "Cra 1 # 2-3",
        "departamento": "05 - Antioquia",
        "municipio": "05001 - Medellín (Antioquia)",
    }

    def _catalogos(self) -> CatalogosProveedor:
        return CatalogosProveedor(
            tipos_identificacion=self._opciones("tipos_identificacion"),
            tipos_organizacion=self._opciones("tipos_organizacion"),
            departamentos=self._opciones("departamentos"),
            municipios=tuple(
                Municipio(codigo=m.code, nombre=m.value, departamento=m.department_code)
                for m in self._registros_activos("municipios")
            ),
        )
