import { useRef, useState } from "react";
import { registrarAbono } from "@ingefact/core-api";
import { Button, FieldError, FormAlert, fieldA11y } from "@ingefact/ui";
import { fechaHoyColombia } from "@ingefact/utils";
import CampoNumero from "../../inventory/components/CampoNumero";
import { pesos } from "../../inventory/inventario";
import { MEDIOS, errorAbono, errorFechaAbono } from "../creditos";

const LABEL = "block text-sm font-medium text-neutralCustom-600 mb-1";

/** Lo que paga el cliente: cubre primero lo que vence primero. */
export default function AbonoForm({ credito, onRegistrado }) {
  // Si se corta la red y se envía otra vez, el servidor reconoce el mismo abono.
  const clave = useRef(crypto.randomUUID());
  const [datos, setDatos] = useState({ valor: "", medio: "efectivo", fecha: fechaHoyColombia(), nota: "" });
  const [errores, setErrores] = useState({});
  const [errorGuardar, setErrorGuardar] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const validar = { valor: (v) => errorAbono(v, credito.saldo), fecha: (v) => errorFechaAbono(v) };
  const cambiar = (campo, valor) => {
    setDatos((d) => ({ ...d, [campo]: valor }));
    if (validar[campo]) setErrores((e) => ({ ...e, [campo]: validar[campo](valor) }));
  };

  const guardar = async (e) => {
    e.preventDefault();
    const nuevos = { valor: validar.valor(datos.valor), fecha: validar.fecha(datos.fecha) };
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) return;
    setGuardando(true);
    setErrorGuardar(null);
    try {
      const payload = { ...datos, id: clave.current, valor: Number(datos.valor), nota: datos.nota.trim() || null };
      onRegistrado(await registrarAbono(credito.cliente_id, payload), "Abono registrado.");
    } catch (err) {
      setErrorGuardar(err.message);
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} noValidate className="space-y-4">
      <FormAlert>{errorGuardar}</FormAlert>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <CampoNumero id="valor" label="Valor" prefijo="$" obligatorio value={datos.valor}
            onChange={(v) => cambiar("valor", v)} error={errores.valor} />
          <Button variant="link" onClick={() => cambiar("valor", String(credito.saldo))} className="mt-1 text-sm">
            Pagó todo: {pesos(credito.saldo)}
          </Button>
        </div>
        <div>
          <label htmlFor="medio" className={LABEL}>Medio de pago</label>
          <select id="medio" value={datos.medio} onChange={(e) => cambiar("medio", e.target.value)} className="field w-full">
            {MEDIOS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="fecha" className={LABEL}>
            Fecha <span className="text-fiscal-danger" aria-hidden="true">*</span><span className="sr-only"> (obligatorio)</span>
          </label>
          <input id="fecha" type="date" max={fechaHoyColombia()} value={datos.fecha}
            onChange={(e) => cambiar("fecha", e.target.value)}
            className={`field w-full ${errores.fecha ? "border-fiscal-danger field-invalid" : ""}`}
            {...fieldA11y("fecha", errores.fecha)} />
          <FieldError fieldId="fecha">{errores.fecha}</FieldError>
        </div>
      </div>
      <div>
        <label htmlFor="nota" className={LABEL}>Nota <span className="font-normal text-neutralCustom-500">(opcional)</span></label>
        <input id="nota" maxLength={300} value={datos.nota} onChange={(e) => cambiar("nota", e.target.value)} className="field w-full" />
      </div>
      <div className="flex sm:justify-end">
        <Button type="submit" variant="primary" loading={guardando} className="w-full sm:w-auto">Registrar abono</Button>
      </div>
    </form>
  );
}
