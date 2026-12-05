import { formatoCop, formatoNumero } from "../conciliacion";

function Cifra({ titulo, valor, detalle, tono = "text-neutralCustom-800" }) {
  return (
    <div className="rounded-brand-md border border-neutralCustom-100 bg-neutralCustom-50 px-4 py-3">
      <dt className="text-xs font-medium text-neutralCustom-500">{titulo}</dt>
      <dd className={`mt-1 text-lg font-bold tabular-nums ${tono}`}>{valor}</dd>
      {detalle && <dd className="text-[11px] text-neutralCustom-500">{detalle}</dd>}
    </div>
  );
}

/** Cifras grandes del acumulado del periodo elegido (anio o ultimos 12 meses). */
export default function AcumuladoResumen({ acumulado, titulo }) {
  const enGanancia = acumulado.ganancia >= 0;
  return (
    <section aria-label={titulo} className="px-6 pb-4">
      <h4 className="text-sm font-medium text-neutralCustom-700 mb-2">{titulo}</h4>
      <dl className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Cifra
          titulo="Documentos emitidos"
          valor={formatoNumero(acumulado.documentos)}
          detalle={`${formatoNumero(acumulado.documentos_cobrados_clientes)} cobrados a clientes`}
        />
        <Cifra
          titulo="Ingresos por paquetes"
          valor={formatoCop(acumulado.ingresos_paquetes)}
          detalle={`${formatoNumero(acumulado.paquetes_vendidos)} paquetes vendidos`}
        />
        <Cifra
          titulo="Costo de Alegra"
          valor={formatoCop(acumulado.costo_alegra)}
          detalle={`${acumulado.meses_conciliados} de ${acumulado.meses} meses con factura real`}
        />
        <Cifra titulo="Servidor y comisión" valor={formatoCop(acumulado.costo_servidor_cop + acumulado.comision)} />
        <Cifra
          titulo={enGanancia ? "Ganancia acumulada" : "Pérdida acumulada"}
          valor={formatoCop(Math.abs(acumulado.ganancia))}
          tono={enGanancia ? "text-brand-700" : "text-fiscal-danger"}
        />
      </dl>
    </section>
  );
}
