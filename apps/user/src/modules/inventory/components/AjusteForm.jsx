import { useState } from "react";
import { ajustarExistencia } from "@ingefact/core-api";
import { FormAlert } from "@ingefact/ui";
import { formatearCantidad } from "@ingefact/utils";
import { MOTIVOS, diferenciaAjuste, pesos, pideCosto, textoResultadoAjuste, validarAjuste } from "../inventario";
import AccionesFormulario from "./AccionesFormulario";
import CampoNumero from "./CampoNumero";

const SIN_ERRORES = { cantidad: "", costo: "" };

/** Corrige las existencias: un conteo, una entrada o una salida con su motivo. */
export default function AjusteForm({ producto, onGuardado, onCancelar }) {
  const [valores, setValores] = useState({ motivo: "conteo", cantidad: "", costo: "", nota: "" });
  const [errores, setErrores] = useState(SIN_ERRORES);
  const [errorGuardar, setErrorGuardar] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const { motivo } = valores;
  const diferencia = diferenciaAjuste(motivo, valores.cantidad, producto.cantidad);
  const conCosto = pideCosto(motivo, diferencia);

  const cambiar = (campo) => (valor) => {
    const nuevos = { ...valores, [campo]: valor };
    setValores(nuevos);
    // El motivo cambia las reglas de la cantidad: se revisa si ya la escribió.
    const campoError = campo === "motivo" ? "cantidad" : campo;
    if (campoError in SIN_ERRORES && (campo !== "motivo" || nuevos.cantidad !== "")) {
      setErrores((e) => ({ ...e, [campoError]: validarAjuste(nuevos, producto.cantidad)[campoError] }));
    }
  };

  const guardar = async (e) => {
    e.preventDefault();
    const nuevos = validarAjuste(valores, producto.cantidad);
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) return;
    setGuardando(true);
    setErrorGuardar(null);
    try {
      await ajustarExistencia(producto.producto_id, {
        motivo,
        cantidad: Number(valores.cantidad),
        costo_unitario: conCosto && valores.costo !== "" ? Number(valores.costo) : null,
        nota: valores.nota.trim() || null,
      });
      onGuardado();
    } catch (err) {
      setErrorGuardar(err.message);
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} noValidate className="space-y-5">
      <p className="text-sm text-neutralCustom-600">
        Según el sistema hay <strong className="text-neutralCustom-800">{formatearCantidad(producto.cantidad)}</strong>.
      </p>
      <FormAlert>{errorGuardar}</FormAlert>
      <div>
        <label htmlFor="motivo" className="block text-sm font-medium text-neutralCustom-600 mb-1">¿Qué pasó?</label>
        <select id="motivo" value={motivo} onChange={(e) => cambiar("motivo")(e.target.value)} className="field w-full">
          {MOTIVOS.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <CampoNumero id="cantidad" obligatorio value={valores.cantidad} onChange={cambiar("cantidad")} error={errores.cantidad}
          label={motivo === "conteo" ? "¿Cuántas hay?" : motivo === "entrada" ? "¿Cuántas entran?" : "¿Cuántas salen?"} />
        {conCosto && (
          <CampoNumero id="costo" label="Costo por unidad" prefijo="$" obligatorio={motivo === "entrada"} value={valores.costo}
            onChange={cambiar("costo")} error={errores.costo}
            ayuda={motivo === "entrada"
              ? `El último fue ${pesos(producto.ultimo_costo)}.`
              : `Si lo dejas vacío se usa el último: ${pesos(producto.ultimo_costo)}.`} />
        )}
      </div>
      <p role="status" className="min-h-5 text-sm font-medium text-neutralCustom-800">
        {errores.cantidad ? "" : textoResultadoAjuste(diferencia, producto.cantidad)}
      </p>
      <div>
        <label htmlFor="nota" className="block text-sm font-medium text-neutralCustom-600 mb-1">
          Nota <span className="font-normal text-neutralCustom-500">(opcional)</span>
        </label>
        <input id="nota" type="text" maxLength={300} value={valores.nota} onChange={(e) => cambiar("nota")(e.target.value)}
          className="field w-full" placeholder="Ej. Se rompió al descargar" />
      </div>
      <AccionesFormulario onCancelar={onCancelar} guardando={guardando} texto="Guardar ajuste" />
    </form>
  );
}
