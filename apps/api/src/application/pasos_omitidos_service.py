import uuid

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from src.domain.tenant_dashboard import PASOS_OMITIBLES
from src.infrastructure.db.models import Empresa

MENSAJE_PASO_NO_OMITIBLE = (
    "Este paso no se puede omitir: la habilitación ante la DIAN es necesaria "
    "también para la aceptación de facturas recibidas."
)


def ordenar_omitidos(pasos: list[str] | None) -> list[str]:
    """Solo los pasos omitibles, sin repetidos y en el orden del checklist."""
    guardados = set(pasos or [])
    return [paso for paso in PASOS_OMITIBLES if paso in guardados]


class PasosOmitidosService:
    """Pasos del checklist de primeros pasos que la empresa decidio omitir.
    Omitir no borra nada: si luego hace el paso, el checklist lo muestra
    hecho igual."""

    def __init__(self, db: Session):
        self.db = db

    def omitir(self, empresa_id: uuid.UUID, paso: str) -> list[str]:
        empresa = self._empresa(empresa_id)
        self._validar(paso)
        return self._guardar(empresa, [*(empresa.pasos_omitidos or []), paso])

    def restaurar(self, empresa_id: uuid.UUID, paso: str) -> list[str]:
        empresa = self._empresa(empresa_id)
        self._validar(paso)
        return self._guardar(empresa, [p for p in (empresa.pasos_omitidos or []) if p != paso])

    @staticmethod
    def _validar(paso: str) -> None:
        if paso not in PASOS_OMITIBLES:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, MENSAJE_PASO_NO_OMITIBLE)

    def _empresa(self, empresa_id: uuid.UUID) -> Empresa:
        empresa = self.db.get(Empresa, empresa_id)
        if empresa is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Empresa no encontrada.")
        return empresa

    def _guardar(self, empresa: Empresa, pasos: list[str]) -> list[str]:
        # Lista nueva: JSONB no detecta cambios hechos en el mismo objeto.
        empresa.pasos_omitidos = ordenar_omitidos(pasos)
        self.db.commit()
        return empresa.pasos_omitidos
