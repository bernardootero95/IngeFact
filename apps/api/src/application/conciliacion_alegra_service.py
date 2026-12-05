"""Historico mensual de documentos emitidos y conciliacion con Alegra.

Para cada mes calendario (hora de Colombia) compara los documentos que
IngeFact registra como cobrables por Alegra (documentos_alegra) con lo que
Alegra facturo de verdad (ConciliacionAlegra, escrito por el admin), y arma
las finanzas del mes: paquetes vendidos, costo de Alegra, servidor,
comision y ganancia.

El costo del servidor es el que el admin escribe por mes; si no lo ha
escrito, se estima con la configuracion vigente, y antes del lanzamiento de
IngeFact (Settings.mes_lanzamiento) es 0: no habia servidor. La comision
usa la configuracion vigente."""

import io
from datetime import datetime, timedelta

from fastapi import HTTPException, status
from openpyxl import Workbook
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.application import documentos_alegra
from src.application.configuracion_service import ConfiguracionService
from src.application.exportacion_service import ExportacionService, Hoja
from src.application.suscripcion_service import contar_documentos_aceptados
from src.core.config import get_settings
from src.core.precio_paquete import costo_alegra_mes
from src.core.tiempo import ZONA_HORARIA_COLOMBIA
from src.domain.conciliacion_alegra import PATRON_MES
from src.infrastructure.db.models import ConciliacionAlegra, VentaPaquete


def rango_mes(mes: str) -> tuple[datetime, datetime]:
    """Primer y ultimo instante del mes "AAAA-MM" en hora de Colombia."""
    coincidencia = PATRON_MES.match(mes or "")
    if not coincidencia:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="El mes debe tener la forma AAAA-MM."
        )
    anio, numero = int(coincidencia.group(1)), int(coincidencia.group(2))
    inicio = datetime(anio, numero, 1, tzinfo=ZONA_HORARIA_COLOMBIA)
    siguiente = datetime(anio + numero // 12, numero % 12 + 1, 1, tzinfo=ZONA_HORARIA_COLOMBIA)
    return inicio, siguiente - timedelta(microseconds=1)


def ultimos_meses(cantidad: int, hasta: datetime | None = None) -> list[str]:
    """Los `cantidad` meses que terminan en el actual, del mas viejo al mas nuevo."""
    ahora = (hasta or datetime.now(ZONA_HORARIA_COLOMBIA)).astimezone(ZONA_HORARIA_COLOMBIA)
    indice = ahora.year * 12 + ahora.month - 1
    return [f"{i // 12}-{i % 12 + 1:02d}" for i in range(indice - cantidad + 1, indice + 1)]


def meses_del_anio(anio: int, hasta: datetime | None = None) -> list[str]:
    """Meses del anio hasta el actual (un anio futuro no tiene ninguno)."""
    ahora = (hasta or datetime.now(ZONA_HORARIA_COLOMBIA)).astimezone(ZONA_HORARIA_COLOMBIA)
    ultimo = 12 if anio < ahora.year else ahora.month if anio == ahora.year else 0
    return [f"{anio}-{numero:02d}" for numero in range(1, ultimo + 1)]


# Campos del resumen mensual que se suman para el acumulado.
_CAMPOS_SUMABLES = (
    "documentos",
    "documentos_cobrados_clientes",
    "paquetes_vendidos",
    "ingresos_paquetes",
    "costo_alegra_estimado",
    "costo_alegra",
    "costo_servidor_cop",
    "comision",
    "ganancia",
)


def acumular(meses: list[dict]) -> dict:
    """Totales de un periodo. Lo facturado por Alegra y sus diferencias solo
    suman los meses donde ya se escribio la factura (meses_conciliados), para
    no comparar contra meses pendientes."""
    acumulado = {campo: sum(m[campo] for m in meses) for campo in _CAMPOS_SUMABLES}
    tipos = meses[0]["por_tipo"].keys() if meses else documentos_alegra.TIPOS_DOCUMENTO_ALEGRA
    acumulado["por_tipo"] = {t: sum(m["por_tipo"][t] for m in meses) for t in tipos}

    con_documentos = [m for m in meses if m["alegra_documentos_facturados"] is not None]
    con_valor = [m for m in meses if m["alegra_valor_facturado"] is not None]
    acumulado["meses"] = len(meses)
    acumulado["meses_conciliados"] = len(con_documentos)
    acumulado["alegra_documentos_facturados"] = (
        sum(m["alegra_documentos_facturados"] for m in con_documentos) if con_documentos else None
    )
    acumulado["diferencia_documentos"] = (
        sum(m["diferencia_documentos"] for m in con_documentos) if con_documentos else None
    )
    acumulado["alegra_valor_facturado"] = sum(m["alegra_valor_facturado"] for m in con_valor) if con_valor else None
    acumulado["diferencia_valor"] = sum(m["diferencia_valor"] for m in con_valor) if con_valor else None
    return acumulado


def _fecha_local(valor: datetime | None):
    # openpyxl no guarda datetimes con zona: se escribe la hora de Colombia.
    return valor.astimezone(ZONA_HORARIA_COLOMBIA).replace(tzinfo=None) if valor else None


class ConciliacionAlegraService:
    def __init__(self, db: Session):
        self.db = db

    def historico(self, meses: int) -> list[dict]:
        return self._resumenes(ultimos_meses(meses))

    def historico_anual(self, anio: int) -> list[dict]:
        return self._resumenes(meses_del_anio(anio))

    def anios_disponibles(self) -> list[int]:
        """Desde el anio del lanzamiento (o el primer mes con factura de
        Alegra escrita, si es anterior) hasta el actual, del mas nuevo al mas viejo."""
        actual = datetime.now(ZONA_HORARIA_COLOMBIA).year
        primero = int(get_settings().mes_lanzamiento[:4])
        meses = list(self._conciliaciones())
        if meses:
            primero = min(primero, int(min(meses)[:4]))
        return list(range(actual, min(primero, actual) - 1, -1))

    def _resumenes(self, meses: list[str]) -> list[dict]:
        config = ConfiguracionService(self.db).obtener()
        registros = self._conciliaciones()
        return [self._resumen(mes, config, registros.get(mes)) for mes in meses]

    def detalle(self, mes: str) -> dict:
        inicio, fin = rango_mes(mes)
        config = ConfiguracionService(self.db).obtener()
        registro = self.db.get(ConciliacionAlegra, mes)
        return {
            "resumen": self._resumen(mes, config, registro),
            "por_empresa": documentos_alegra.contar_por_empresa(self.db, inicio, fin),
            "documentos": documentos_alegra.listar(self.db, inicio, fin),
        }

    def guardar(self, mes: str, *, documentos_facturados, valor_facturado, costo_servidor, notas) -> dict:
        rango_mes(mes)
        registro = self.db.get(ConciliacionAlegra, mes) or ConciliacionAlegra(mes=mes)
        registro.documentos_facturados = documentos_facturados
        registro.valor_facturado = valor_facturado
        registro.costo_servidor = costo_servidor
        registro.notas = notas
        self.db.add(registro)
        self.db.commit()
        return self.detalle(mes)

    def libro_excel(self, mes: str) -> bytes:
        datos = self.detalle(mes)
        resumen = datos["resumen"]
        nombres = documentos_alegra.NOMBRE_TIPO
        tipos = documentos_alegra.TIPOS_DOCUMENTO_ALEGRA

        filas_resumen = [(nombres[t], resumen["por_tipo"][t]) for t in tipos]
        filas_resumen += [
            ("Total registrado en IngeFact", resumen["documentos"]),
            ("Documentos facturados por Alegra", resumen["alegra_documentos_facturados"]),
            ("Diferencia (Alegra - IngeFact)", resumen["diferencia_documentos"]),
            ("Costo estimado de Alegra (COP)", resumen["costo_alegra_estimado"]),
            ("Valor facturado por Alegra (COP)", resumen["alegra_valor_facturado"]),
            ("Diferencia de valor (COP)", resumen["diferencia_valor"]),
            ("Costo del servidor (COP)", resumen["costo_servidor_cop"]),
            ("Costo del servidor es el real", "Sí" if resumen["costo_servidor_es_real"] else "No, estimado"),
        ]
        hojas = (
            Hoja(f"Resumen {mes}", ("Concepto", "Valor"), filas_resumen),
            Hoja(
                "Por empresa",
                ("Empresa", "NIT", *(nombres[t] for t in tipos), "Total"),
                [
                    (e["razon_social"], e["nit"], *(e["por_tipo"][t] for t in tipos), e["total"])
                    for e in datos["por_empresa"]
                ],
            ),
            Hoja(
                "Documentos",
                ("Fecha de envío", "Tipo", "Número", "Empresa", "NIT", "CUFE / CUDE / CUNE", "Estado"),
                [
                    (
                        _fecha_local(d["fecha"]),
                        nombres[d["tipo"]],
                        d["numero"],
                        d["razon_social"],
                        d["nit"],
                        d["codigo_unico"],
                        d["estado"],
                    )
                    for d in datos["documentos"]
                ],
            ),
        )
        libro = Workbook()
        libro.remove(libro.active)
        for hoja in hojas:
            ExportacionService._escribir_hoja(libro, hoja)
        salida = io.BytesIO()
        libro.save(salida)
        return salida.getvalue()

    def _conciliaciones(self) -> dict[str, ConciliacionAlegra]:
        return {r.mes: r for r in self.db.execute(select(ConciliacionAlegra)).scalars()}

    def _resumen(self, mes: str, config: dict, registro: ConciliacionAlegra | None) -> dict:
        inicio, fin = rango_mes(mes)
        por_tipo = documentos_alegra.contar_por_tipo(self.db, inicio, fin)
        documentos = sum(por_tipo.values())
        paquetes, ingresos = self.db.execute(
            select(func.count(), func.coalesce(func.sum(VentaPaquete.precio), 0)).where(
                VentaPaquete.creado >= inicio, VentaPaquete.creado <= fin
            )
        ).one()
        ingresos = float(ingresos)

        alegra_documentos = registro.documentos_facturados if registro else None
        alegra_valor = float(registro.valor_facturado) if registro and registro.valor_facturado is not None else None
        costo_estimado = costo_alegra_mes(documentos)
        costo_alegra = alegra_valor if alegra_valor is not None else costo_estimado
        servidor_real = (
            float(registro.costo_servidor) if registro and registro.costo_servidor is not None else None
        )
        servidor_estimado = (
            config["costo_servidor_usd"] * config["trm_usd_cop"] if mes >= get_settings().mes_lanzamiento else 0.0
        )
        costo_servidor = servidor_real if servidor_real is not None else servidor_estimado
        comision = ingresos * config["comision_paquetes_pct"] / 100

        return {
            "mes": mes,
            "documentos": documentos,
            "por_tipo": por_tipo,
            "documentos_cobrados_clientes": contar_documentos_aceptados(self.db, inicio, fin),
            "paquetes_vendidos": paquetes,
            "ingresos_paquetes": ingresos,
            "costo_alegra_estimado": costo_estimado,
            "costo_alegra": costo_alegra,
            "costo_alegra_es_real": alegra_valor is not None,
            "costo_servidor_cop": costo_servidor,
            "costo_servidor_estimado": servidor_estimado,
            "costo_servidor_es_real": servidor_real is not None,
            "servidor_valor_facturado": servidor_real,
            "comision": comision,
            "ganancia": ingresos - costo_alegra - costo_servidor - comision,
            "alegra_documentos_facturados": alegra_documentos,
            "alegra_valor_facturado": alegra_valor,
            "diferencia_documentos": alegra_documentos - documentos if alegra_documentos is not None else None,
            "diferencia_valor": alegra_valor - costo_estimado if alegra_valor is not None else None,
            "notas": registro.notas if registro else None,
        }
