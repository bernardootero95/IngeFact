"""
Completa `identificationType` en las empresas que no lo tienen en Alegra
(PATCH /companies/{id}).

Motivo (hallazgo 2026-12-18): las empresas creadas directamente en Alegra
pueden venir sin ese campo. El sync lo guarda como "31" en IngeFact, asi que
el vacio no se ve aqui, pero Alegra rechaza sus documentos con "The
'identificationType' attribute is required". CreateEmpresaAlegraService si lo
manda al crear empresas desde IngeFact.

Solo escribe donde Alegra no tiene valor. Si el tipo es NIT, exige ademas que
el digito de verificacion corresponda al numero: si no, la deja para revisar a
mano. Idempotente.

USO (produccion, dentro del contenedor api):
    docker compose -f docker-compose.prod.yml exec api python scripts/completar_tipo_identificacion_alegra.py
        -> solo reporta (consulta Alegra, no escribe)
    ... --aplicar
        -> completa el campo en Alegra

Apunta a lo que digan ALEGRA_TOKEN/DATABASE_URL del entorno donde se corre --
para produccion lo corre el usuario, nunca un asistente conectado directo al
servidor.
"""

import sys
from pathlib import Path

from dotenv import load_dotenv

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
load_dotenv(Path(__file__).resolve().parent.parent / ".env")

from sqlalchemy import create_engine, select  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from src.core.alegra_client import AlegraApiError, AlegraClient, AlegraTransientError  # noqa: E402
from src.core.config import get_settings  # noqa: E402
from src.core.nit import NIT_IDENTIFICATION_TYPE, is_valid_dv  # noqa: E402
from src.infrastructure.db.models import Empresa  # noqa: E402


def _tipo_confiable(empresa: Empresa) -> bool:
    """El "31" de IngeFact puede ser el default del sync, no un dato real: el
    DV confirma que el numero si es un NIT."""
    if empresa.tipo_identificacion != NIT_IDENTIFICATION_TYPE:
        return bool(empresa.tipo_identificacion)
    return is_valid_dv(empresa.numero_identificacion or "", empresa.digito_verificacion or "")


def completar(empresas: list[Empresa], alegra: AlegraClient, aplicar: bool) -> dict[str, int]:
    conteo = {"completas": 0, "pendientes": 0, "corregidas": 0, "por_revisar": 0, "fallidas": 0}
    for empresa in empresas:
        etiqueta = f"{empresa.razon_social} (NIT {empresa.numero_identificacion}, id_alegra={empresa.id_alegra})"
        try:
            if alegra.get_company(empresa.id_alegra).get("identificationType"):
                conteo["completas"] += 1
                continue
            if not _tipo_confiable(empresa):
                conteo["por_revisar"] += 1
                print(f"REVISAR {etiqueta}: el digito de verificacion no corresponde al NIT")
                continue
            if not aplicar:
                conteo["pendientes"] += 1
                print(f"FALTA   {etiqueta}: se completaria con {empresa.tipo_identificacion}")
                continue
            alegra.update_company(empresa.id_alegra, {"identificationType": empresa.tipo_identificacion})
            conteo["corregidas"] += 1
            print(f"OK      {etiqueta}: {empresa.tipo_identificacion}")
        except (AlegraApiError, AlegraTransientError) as exc:
            conteo["fallidas"] += 1
            print(f"ERROR   {etiqueta}: {exc}")
    return conteo


def main() -> None:
    aplicar = "--aplicar" in sys.argv
    settings = get_settings()
    print(f"Ambiente Alegra: {settings.alegra_env} ({settings.alegra_base_url})")

    with sessionmaker(bind=create_engine(settings.database_url))() as db:
        empresas = list(
            db.scalars(select(Empresa).where(Empresa.id_alegra.is_not(None)).order_by(Empresa.razon_social))
        )
        print(f"{len(empresas)} empresa(s) con id_alegra asignado.\n")
        conteo = completar(empresas, AlegraClient(), aplicar)

    print("\n" + ", ".join(f"{clave}: {total}" for clave, total in conteo.items()))
    if not aplicar:
        print("Modo reporte: no se escribio nada. Corre de nuevo con --aplicar para completar las que faltan.")
    if conteo["fallidas"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
