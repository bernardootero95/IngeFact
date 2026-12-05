import { useState } from "react";
import { Button, FieldError, fieldA11y } from "@ingefact/ui";
import EstadoBadge from "./EstadoBadge";
import { formatoCop, formatoNumero, payloadFacturaAlegra, validarFacturaAlegra } from "../conciliacion";

const desdeResumen = (r) => ({
  documentos: r.alegra_documentos_facturados ?? "",
  valor: r.alegra_valor_facturado ?? "",
  servidor: r.servidor_valor_facturado ?? "",
  notas: r.notas ?? "",
});

/**
 * Lo que dice la factura de Alegra del mes, con la comparacion al lado. El
 * padre lo monta con key={mes} para que al cambiar de mes arranque con los
 * valores guardados de ese mes.
 */
export default function FacturaAlegraForm({ resumen, onGuardar }) {
  const [valores, setValores] = useState(() => desdeResumen(resumen));
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState(null);
  const errores = validarFacturaAlegra(valores);
  const hayErrores = Object.keys(errores).length > 0;

  const cambiar = (campo) => (e) => setValores((v) => ({ ...v, [campo]: e.target.value }));

  const guardar = async (e) => {
    e.preventDefault();
    if (hayErrores) return;
    setGuardando(true);
    setErrorGuardar(null);
    try {
      await onGuardar(payloadFacturaAlegra(valores));
    } catch (err) {
      setErrorGuardar(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const diferencia = resumen.diferencia_documentos;

  return (
    <form onSubmit={guardar} noValidate className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="alegra-documentos" className="block text-sm font-medium text-neutralCustom-700 mb-1">
            Documentos facturados
          </label>
          <input
            id="alegra-documentos"
            type="text"
            inputMode="numeric"
            value={valores.documentos}
            onChange={cambiar("documentos")}
            placeholder="Ej. 1250"
            className={`field w-full ${errores.documentos ? "field-invalid" : ""}`}
            {...fieldA11y("alegra-documentos", errores.documentos)}
          />
          <FieldError fieldId="alegra-documentos">{errores.documentos}</FieldError>
        </div>
        <div>
          <label htmlFor="alegra-valor" className="block text-sm font-medium text-neutralCustom-700 mb-1">
            Valor facturado (COP)
          </label>
          <input
            id="alegra-valor"
            type="text"
            inputMode="decimal"
            value={valores.valor}
            onChange={cambiar("valor")}
            placeholder="Ej. 123500"
            className={`field w-full ${errores.valor ? "field-invalid" : ""}`}
            {...fieldA11y("alegra-valor", errores.valor)}
          />
          <FieldError fieldId="alegra-valor">{errores.valor}</FieldError>
        </div>
      </div>
      <div>
        <label htmlFor="costo-servidor" className="block text-sm font-medium text-neutralCustom-700 mb-1">
          Costo del servidor (COP)
        </label>
        <input
          id="costo-servidor"
          type="text"
          inputMode="decimal"
          value={valores.servidor}
          onChange={cambiar("servidor")}
          placeholder={`Vacío = estimado (${formatoCop(resumen.costo_servidor_estimado)})`}
          className={`field w-full sm:w-1/2 ${errores.servidor ? "field-invalid" : ""}`}
          {...fieldA11y("costo-servidor", errores.servidor)}
          aria-describedby={errores.servidor ? "costo-servidor-error" : "costo-servidor-ayuda"}
        />
        <FieldError fieldId="costo-servidor">{errores.servidor}</FieldError>
        {!errores.servidor && (
          <p id="costo-servidor-ayuda" className="mt-1 text-xs text-neutralCustom-500">
            Lo que pagaste por el servidor este mes. Si lo dejas vacío se usa el estimado
            {resumen.costo_servidor_estimado === 0 ? " (0: IngeFact aún no estaba lanzado)" : " de la configuración"}.
          </p>
        )}
      </div>
      <div>
        <label htmlFor="alegra-notas" className="block text-sm font-medium text-neutralCustom-700 mb-1">
          Notas <span className="font-normal text-neutralCustom-500">(opcional)</span>
        </label>
        <textarea
          id="alegra-notas"
          rows={2}
          value={valores.notas}
          onChange={cambiar("notas")}
          placeholder="Número de la factura de Alegra, aclaraciones..."
          className={`field w-full ${errores.notas ? "field-invalid" : ""}`}
          {...fieldA11y("alegra-notas", errores.notas)}
        />
        <FieldError fieldId="alegra-notas">{errores.notas}</FieldError>
      </div>

      <div className="rounded-brand-md bg-neutralCustom-50 p-4 space-y-1.5 text-sm" aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <span className="text-neutralCustom-600">Resultado</span>
          <EstadoBadge resumen={resumen} />
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-neutralCustom-600">Emitidos según IngeFact</span>
          <span className="font-medium text-neutralCustom-800 tabular-nums">{formatoNumero(resumen.documentos)}</span>
        </div>
        {diferencia !== null && diferencia !== 0 && (
          <p className={`text-xs ${diferencia > 0 ? "text-fiscal-danger" : "text-fiscal-info"}`}>
            Alegra factura {formatoNumero(Math.abs(diferencia))} documentos {diferencia > 0 ? "más" : "menos"} de los
            que IngeFact registra. Revisa el detalle por empresa y por documento abajo, o descárgalo en Excel.
          </p>
        )}
        <div className="flex justify-between gap-3">
          <span className="text-neutralCustom-600">Costo estimado con las tarifas</span>
          <span className="font-medium text-neutralCustom-800 tabular-nums">{formatoCop(resumen.costo_alegra_estimado)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-neutralCustom-600">
            Costo del servidor {resumen.costo_servidor_es_real ? "(real)" : "(estimado)"}
          </span>
          <span className="font-medium text-neutralCustom-800 tabular-nums">{formatoCop(resumen.costo_servidor_cop)}</span>
        </div>
        {resumen.diferencia_valor !== null && (
          <div className="flex justify-between gap-3">
            <span className="text-neutralCustom-600">Diferencia de valor</span>
            <span className="font-medium text-neutralCustom-800 tabular-nums">
              {resumen.diferencia_valor > 0 ? "+" : ""}
              {formatoCop(resumen.diferencia_valor)}
            </span>
          </div>
        )}
      </div>

      {errorGuardar && <p className="text-sm text-fiscal-danger" role="alert">{errorGuardar}</p>}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={guardando || hayErrores}>
          {guardando ? "Guardando..." : "Guardar conciliación"}
        </Button>
      </div>
    </form>
  );
}
