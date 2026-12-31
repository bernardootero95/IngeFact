import { NOMBRE_PRODUCTO, PUNTO_VENTA } from "../../companies/cambioPlan";
import { formatoCop, formatoNumero } from "../../conciliacion/conciliacion";

const formatoFecha = (iso) =>
  new Date(iso).toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    timeZone: "America/Bogota",
  });

function FilaDesglose({ etiqueta, valor, negativo = false, fuerte = false }) {
  return (
    <div
      className={`flex items-center justify-between py-2 ${
        fuerte ? "border-t border-neutralCustom-100 mt-1 pt-3" : ""
      }`}
    >
      <span className={`text-sm ${fuerte ? "font-semibold text-neutralCustom-800" : "text-neutralCustom-600"}`}>
        {etiqueta}
      </span>
      <span className={`text-sm tabular-nums ${fuerte ? "font-bold" : "font-medium"} text-neutralCustom-800`}>
        {negativo ? "− " : ""}
        {formatoCop(valor)}
      </span>
    </div>
  );
}

/** Paquetes vendidos en el mes en curso. */
export function VentasMes({ finanzas }) {
  const { ventas } = finanzas;
  return (
    <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-medium text-neutralCustom-800">Paquetes vendidos este mes</h3>
        <span className="text-sm font-semibold text-neutralCustom-800 tabular-nums">
          {formatoCop(finanzas.ingresos_paquetes)}
        </span>
      </div>
      <p className="text-xs text-neutralCustom-500 mt-0.5 mb-4">
        {ventas.length} {ventas.length === 1 ? "venta" : "ventas"} · {formatoNumero(finanzas.documentos_vendidos_mes)}{" "}
        documentos · cupo máximo del mes {formatoNumero(finanzas.documentos_maximos_mes)}
      </p>
      {ventas.length === 0 ? (
        <p className="text-sm text-neutralCustom-500">Aún no hay paquetes vendidos este mes.</p>
      ) : (
        <ul className="max-h-60 overflow-y-auto divide-y divide-neutralCustom-100 pr-1" tabIndex={0} aria-label="Ventas del mes">
          {ventas.map((venta) => (
            <li key={venta.id} className="py-3 flex items-center justify-between gap-3 first:pt-0">
              <div className="min-w-0">
                <p className="text-sm font-medium text-neutralCustom-800 truncate">{venta.razon_social}</p>
                <p className="text-xs text-neutralCustom-500 mt-0.5">
                  {venta.es_bolsa ? "Bolsa" : NOMBRE_PRODUCTO[venta.producto]} · {formatoNumero(venta.max_documentos)}{" "}
                  documentos{venta.producto === PUNTO_VENTA && !venta.es_bolsa && " al mes"} ·{" "}
                  {formatoFecha(venta.fecha_compra)}
                </p>
              </div>
              <span className="text-sm font-medium text-neutralCustom-800 shrink-0 tabular-nums">
                {formatoCop(venta.precio)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** De donde sale la ganancia o perdida del mes en curso. */
export function DesgloseGanancia({ finanzas }) {
  const enGanancia = finanzas.ganancia >= 0;
  return (
    <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
      <h3 className="text-base font-medium text-neutralCustom-800">Ganancia o pérdida del mes</h3>
      <p className="text-xs text-neutralCustom-500 mt-0.5 mb-3">
        Servidor: US$ {finanzas.costo_servidor_usd} a TRM {formatoNumero(finanzas.trm_usd_cop)}.
      </p>
      <FilaDesglose etiqueta="Paquetes de Documentos" valor={finanzas.ingresos_documentos} />
      <FilaDesglose etiqueta="Punto de venta (planes y bolsas)" valor={finanzas.ingresos_punto_venta} />
      <FilaDesglose
        etiqueta={`Costo de Alegra (${formatoNumero(finanzas.documentos_emitidos)} documentos)`}
        valor={finanzas.costo_alegra}
        negativo
      />
      <FilaDesglose etiqueta="Costo del servidor" valor={finanzas.costo_servidor_cop} negativo />
      <FilaDesglose
        etiqueta={`Comisión (${finanzas.comision_pct}% de paquetes)`}
        valor={finanzas.comision}
        negativo
      />
      <FilaDesglose etiqueta={enGanancia ? "Ganancia" : "Pérdida"} valor={Math.abs(finanzas.ganancia)} fuerte />
    </div>
  );
}
