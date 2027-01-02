import { useRef } from "react";
import { Button } from "@ingefact/ui";
import { MEDIOS } from "../../credits/creditos";
import { pesos } from "../../inventory/inventario";
import { EFECTIVO, sugerirEfectivo } from "../carrito";

const idDe = (medio) => `pago-${medio}`;
const nombreDe = (medio) => MEDIOS.find((m) => m.value === medio).label;

function ValorPago({ pago, total, unico, aCredito, resuelto, onCambiar, onQuitar }) {
  const campo = useRef(null);
  const id = idDe(pago.medio);
  // El foco vuelve al valor: ahí Enter cobra.
  const poner = (valor) => {
    onCambiar(valor);
    campo.current.focus();
  };
  const efectivo = pago.medio === EFECTIVO;
  return (
    <div className="p-3 bg-neutralCustom-50 rounded-brand-md space-y-2">
      <div className="flex items-center gap-3">
        <label htmlFor={id} className="flex-1 text-sm font-medium text-neutralCustom-700">
          {efectivo && !aCredito ? "Efectivo recibido" : nombreDe(pago.medio)}
        </label>
        <div className="relative w-44">
          <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-neutralCustom-500">$</span>
          <input ref={campo} id={id} type="number" inputMode="decimal" min="0" step="any" autoFocus value={pago.valor}
            placeholder={String(resuelto ?? 0)} onChange={(e) => onCambiar(e.target.value)}
            className="field field-lg w-full pl-7 text-right text-base tabular-nums" />
        </div>
        {(!unico || aCredito) && <Button variant="ghost" size="sm" onClick={onQuitar} aria-label={`Quitar ${nombreDe(pago.medio)}`}>Quitar</Button>}
      </div>
      {efectivo && unico && !aCredito && (
        <div className="flex flex-wrap gap-2 justify-end">
          <Button size="sm" onClick={() => poner("")}>Exacto</Button>
          {sugerirEfectivo(total).map((valor) => (
            <Button key={valor} size="sm" onClick={() => poner(String(valor))}>{pesos(valor)}</Button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Uno o varios medios. El que quede vacío completa lo que falta. */
export default function PagosVenta({ pagos, setPagos, total, aCredito, resueltos }) {
  const alternar = (medio) => {
    if (pagos.some((p) => p.medio === medio)) {
      document.getElementById(idDe(medio)).focus();
      return;
    }
    // Con un solo medio sin valor, elegir otro es cambiarlo; con valor, es un pago mixto.
    const cambia = pagos.length === 1 && pagos[0].valor === "" && !aCredito;
    setPagos(cambia ? [{ medio, valor: "" }] : [...pagos, { medio, valor: "" }]);
  };
  const usados = pagos.map((p) => p.medio);
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-neutralCustom-600 mb-2">{aCredito ? "¿Paga algo ahora?" : "¿Cómo paga?"}</legend>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {MEDIOS.map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={usados.includes(value)} onClick={() => alternar(value)}
            className={`min-h-11 px-3 border rounded-brand-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${
              usados.includes(value) ? "border-brand-600 bg-brand-50 text-brand-700" : "border-neutralCustom-200 text-neutralCustom-700 hover:bg-neutralCustom-50"
            }`}>
            {label}
          </button>
        ))}
      </div>
      {pagos.map((pago) => (
        <ValorPago key={pago.medio} pago={pago} total={total} unico={pagos.length === 1} aCredito={aCredito}
          resuelto={resueltos.find((r) => r.medio === pago.medio)?.valor}
          onCambiar={(valor) => setPagos(pagos.map((p) => (p.medio === pago.medio ? { ...p, valor } : p)))}
          onQuitar={() => setPagos(pagos.filter((p) => p.medio !== pago.medio))} />
      ))}
      {!aCredito && pagos.length === 1 && (
        <p className="text-xs text-neutralCustom-500">¿Paga con dos medios? Escribe cuánto da con este y elige el otro.</p>
      )}
    </fieldset>
  );
}
