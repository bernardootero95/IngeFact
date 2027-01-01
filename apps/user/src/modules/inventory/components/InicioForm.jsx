import { useState } from "react";
import { iniciarExistencia } from "@ingefact/core-api";
import { FormAlert } from "@ingefact/ui";
import { errorCosto, errorExistencia } from "../inventario";
import AccionesFormulario from "./AccionesFormulario";
import CampoNumero from "./CampoNumero";

const VALIDAR = {
  cantidad: (v) => errorExistencia(v),
  costo: (v) => errorCosto(v),
  minima: (v) => errorExistencia(v, { obligatoria: false }),
};

/** Primera vez que se cuenta un producto. */
export default function InicioForm({ producto, onGuardado, onCancelar }) {
  const [valores, setValores] = useState({ cantidad: "", costo: "", minima: "" });
  const [errores, setErrores] = useState({});
  const [errorGuardar, setErrorGuardar] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const cambiar = (campo) => (valor) => {
    setValores((v) => ({ ...v, [campo]: valor }));
    setErrores((e) => ({ ...e, [campo]: VALIDAR[campo](valor) }));
  };

  const guardar = async (e) => {
    e.preventDefault();
    const nuevos = Object.fromEntries(Object.keys(VALIDAR).map((c) => [c, VALIDAR[c](valores[c])]));
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) return;
    setGuardando(true);
    setErrorGuardar(null);
    try {
      await iniciarExistencia(producto.producto_id, {
        cantidad: Number(valores.cantidad),
        costo_unitario: Number(valores.costo),
        minima: valores.minima === "" ? null : Number(valores.minima),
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
        Cuenta lo que tienes hoy. Desde ahora tus facturas descontarán este producto.
      </p>
      <FormAlert>{errorGuardar}</FormAlert>
      <div className="grid gap-5 sm:grid-cols-2">
        <CampoNumero id="cantidad" label="¿Cuántas hay hoy?" obligatorio value={valores.cantidad} onChange={cambiar("cantidad")}
          error={errores.cantidad} ayuda="En la misma unidad en la que lo vendes." />
        <CampoNumero id="costo" label="¿Cuánto te costó cada una?" obligatorio prefijo="$" value={valores.costo}
          onChange={cambiar("costo")} error={errores.costo} ayuda="El valor por unidad, no el total." />
      </div>
      <CampoNumero id="minima" label="Avisar cuando queden" value={valores.minima} onChange={cambiar("minima")}
        error={errores.minima} ayuda="Desde esta cantidad aparecerá en «Por agotarse»." />
      <AccionesFormulario onCancelar={onCancelar} guardando={guardando} texto="Empezar a contar" />
    </form>
  );
}
