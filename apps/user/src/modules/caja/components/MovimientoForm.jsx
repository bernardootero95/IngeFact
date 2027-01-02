import { useRef, useState } from "react";
import { registrarMovimientoCaja } from "@ingefact/core-api";
import { Button, FieldError, FormAlert, fieldA11y } from "@ingefact/ui";
import CampoNumero from "../../inventory/components/CampoNumero";
import { errorMotivo, errorMovimiento } from "../turno";

const VACIO = { tipo: "salida", valor: "", motivo: "" };

/** Dinero que entra o sale de la caja sin ser una venta. */
export default function MovimientoForm({ turno, onRegistrado }) {
  // Si se corta la red y se envía otra vez, el servidor reconoce el mismo movimiento.
  const clave = useRef(crypto.randomUUID());
  const [datos, setDatos] = useState(VACIO);
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const validar = (d) => ({ valor: errorMovimiento(d.tipo, d.valor, turno.efectivo_esperado), motivo: errorMotivo(d.motivo) });
  const cambiar = (campo, valor) => {
    const nuevos = { ...datos, [campo]: valor };
    setDatos(nuevos);
    const revisados = validar(nuevos);
    setErrores((e) => (campo === "tipo" ? { ...e, valor: nuevos.valor && revisados.valor } : { ...e, [campo]: revisados[campo] }));
  };

  const guardar = async (e) => {
    e.preventDefault();
    const revisados = validar(datos);
    setErrores(revisados);
    if (Object.values(revisados).some(Boolean)) return;
    setGuardando(true);
    setError(null);
    try {
      const nuevo = await registrarMovimientoCaja({ id: clave.current, tipo: datos.tipo, valor: Number(datos.valor), motivo: datos.motivo.trim() });
      clave.current = crypto.randomUUID();
      setDatos(VACIO);
      onRegistrado(nuevo, datos.tipo === "entrada" ? "Entrada registrada." : "Salida registrada.");
    } catch (err) {
      setError(err.message);
    }
    setGuardando(false);
  };

  return (
    <form onSubmit={guardar} noValidate className="space-y-4">
      <div>
        <label htmlFor="tipo" className="block text-sm font-medium text-neutralCustom-600 mb-1">Movimiento</label>
        <select id="tipo" value={datos.tipo} onChange={(e) => cambiar("tipo", e.target.value)} className="field w-full">
          <option value="salida">Sale dinero de la caja</option>
          <option value="entrada">Entra dinero a la caja</option>
        </select>
      </div>
      <CampoNumero id="valor" label="Valor" prefijo="$" obligatorio value={datos.valor} onChange={(v) => cambiar("valor", v)} error={errores.valor} />
      <div>
        <label htmlFor="motivo" className="block text-sm font-medium text-neutralCustom-600 mb-1">
          Motivo <span className="text-fiscal-danger" aria-hidden="true">*</span><span className="sr-only"> (obligatorio)</span>
        </label>
        <input id="motivo" maxLength={200} value={datos.motivo} onChange={(e) => cambiar("motivo", e.target.value)}
          placeholder={datos.tipo === "salida" ? "Pago de domicilio" : "Sencillo"}
          className={`field w-full ${errores.motivo ? "field-invalid" : ""}`} {...fieldA11y("motivo", errores.motivo)} />
        <FieldError fieldId="motivo">{errores.motivo}</FieldError>
      </div>
      <FormAlert>{error}</FormAlert>
      <Button type="submit" fullWidth loading={guardando}>Registrar</Button>
    </form>
  );
}
