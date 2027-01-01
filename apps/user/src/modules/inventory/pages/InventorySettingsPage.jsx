import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getConfiguracionInventario, guardarConfiguracionInventario } from "@ingefact/core-api";
import { FormAlert, FormSkeleton } from "@ingefact/ui";
import AccionesFormulario from "../components/AccionesFormulario";
import { AvisoSoloLectura, ErrorDeCarga } from "../components/Avisos";
import InventarioLayout from "../components/InventarioLayout";
import { useSoloLectura } from "../components/useSoloLectura";

const OPCIONES = [
  { valor: true, titulo: "Avisar y dejar vender", texto: "Ves el aviso, pero puedes enviar la factura. La existencia queda en negativo hasta que registres la entrada." },
  { valor: false, titulo: "No dejar vender", texto: "La factura no se envía hasta que haya existencias o cambies la cantidad." },
];

/** Qué hacer cuando se vende más de lo que hay. */
export default function InventorySettingsPage() {
  const navigate = useNavigate();
  const soloLectura = useSoloLectura();
  const [permite, setPermite] = useState(null);
  const [errorCarga, setErrorCarga] = useState(null);
  const [errorGuardar, setErrorGuardar] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(() => {
    setErrorCarga(null);
    getConfiguracionInventario()
      .then((c) => setPermite(c.vender_sin_existencias))
      .catch((err) => setErrorCarga(err.message));
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setErrorGuardar(null);
    try {
      await guardarConfiguracionInventario({ vender_sin_existencias: permite });
      navigate("/inventory");
    } catch (err) {
      setErrorGuardar(err.message);
      setGuardando(false);
    }
  };

  return (
    <InventarioLayout titulo="Configurar inventario" ruta={[{ label: "Inventario", to: "/inventory" }]} actual="Configurar">
      {soloLectura && <AvisoSoloLectura />}
      <section className="max-w-2xl mx-auto bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
        {errorCarga ? (
          <ErrorDeCarga onReintentar={cargar}>No se pudo cargar la configuración: {errorCarga}</ErrorDeCarga>
        ) : permite === null ? (
          <FormSkeleton label="Cargando configuración..." />
        ) : (
          <form onSubmit={guardar} className="space-y-5">
            <FormAlert>{errorGuardar}</FormAlert>
            <fieldset disabled={soloLectura}>
              <legend className="text-base font-semibold text-neutralCustom-800">Si vendes más de lo que hay</legend>
              <p className="mt-1 mb-4 text-sm text-neutralCustom-500">Aplica a las facturas de IngeFact y a tu Punto de venta.</p>
              <div className="space-y-3">
                {OPCIONES.map(({ valor, titulo, texto }) => (
                  <label
                    key={titulo}
                    className={`flex cursor-pointer gap-3 rounded-brand-md border p-4 ${permite === valor ? "border-brand-600 bg-brand-50" : "border-neutralCustom-200"}`}
                  >
                    <input type="radio" name="sin-existencias" checked={permite === valor} onChange={() => setPermite(valor)}
                      className="mt-1 h-4 w-4 accent-brand-600" />
                    <span>
                      <span className="block text-sm font-medium text-neutralCustom-800">{titulo}</span>
                      <span className="block text-sm text-neutralCustom-600">{texto}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {!soloLectura && (
              <AccionesFormulario onCancelar={() => navigate("/inventory")} guardando={guardando} texto="Guardar" />
            )}
          </form>
        )}
      </section>
    </InventarioLayout>
  );
}
