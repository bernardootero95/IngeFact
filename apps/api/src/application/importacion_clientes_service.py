from src.application.importacion_terceros_service import ImportacionTercerosService
from src.core.nit import nit_check_digit
from src.domain.importacion_clientes import ESQUEMA_CLIENTES, CatalogosCliente
from src.domain.importacion_terceros import MAX_FILAS_POR_ARCHIVO
from src.infrastructure.db.models import Cliente


class ImportacionClientesService(ImportacionTercerosService):
    esquema = ESQUEMA_CLIENTES
    modelo = Cliente
    instrucciones = (
        'Escribe un cliente por fila en la hoja "Clientes". No cambies los títulos de la primera fila.',
        "Las columnas con * son obligatorias.",
        "En las columnas con lista, elige una de las opciones.",
        "Escribe el NIT sin puntos. Si dejas el DV vacío, lo calculamos.",
        f"Cada archivo puede tener hasta {MAX_FILAS_POR_ARCHIVO} clientes.",
        "Los clientes que ya tienes registrados no se modifican.",
    )
    ejemplo = {
        "tipo_identificacion": "31 - NIT",
        "numero_identificacion": "900123456",
        "digito_verificacion": nit_check_digit("900123456"),
        "nombre": "Comercializadora Ejemplo S.A.S.",
        "correo_electronico": "facturas@ejemplo.com",
        "telefono": "3001234567",
        "regimen_fiscal": "48 - Responsable de IVA",
    }

    def _catalogos(self) -> CatalogosCliente:
        return CatalogosCliente(
            tipos_identificacion=self._opciones("tipos_identificacion"),
            tipos_organizacion=self._opciones("tipos_organizacion"),
            responsabilidades_fiscales=self._opciones("responsabilidades_fiscales"),
            tributos=self._opciones("tributos"),
        )
