import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { crearCompraPorCufe } from "@ingefact/core-api";
import { Button, FieldError, FormAlert, fieldA11y } from "@ingefact/ui";
import AccionesFormulario from "../../inventory/components/AccionesFormulario";
import InventarioLayout from "../../inventory/components/InventarioLayout";
import { useSoloLectura } from "../../inventory/components/useSoloLectura";

const validar = (cufe) => (cufe.trim() ? "" : "Pega el CUFE de la factura.");

/** La factura del proveedor se lee de la DIAN y queda en borrador. */
export default function PurchaseCufePage() {
  const navigate = useNavigate();
  const soloLectura = useSoloLectura();
  const [cufe, setCufe] = useState("");
  const [error, setError] = useState("");
  const [errorConsulta, setErrorConsulta] = useState(null);
  const [consultando, setConsultando] = useState(false);
  if (soloLectura) return <Navigate to="/purchases" replace />;

  const consultar = async (e) => {
    e.preventDefault();
    const falta = validar(cufe);
    setError(falta);
    if (falta) return;
    setConsultando(true);
    setErrorConsulta(null);
    try {
      const compra = await crearCompraPorCufe(cufe.trim());
      navigate(`/purchases/${compra.id}/edit`, { replace: true });
    } catch (err) {
      setErrorConsulta(err.message);
      setConsultando(false);
    }
  };

  return (
    <InventarioLayout titulo="Registrar con CUFE" ruta={[{ label: "Compras", to: "/purchases" }]} actual="Con CUFE">
      <form onSubmit={consultar} noValidate
        className="max-w-2xl mx-auto bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6 space-y-5">
        <p className="text-sm text-neutralCustom-600">
          Buscamos la factura en la DIAN y traemos sus productos, cantidades y costos. No gasta documentos de tu plan.
        </p>
        <FormAlert>{errorConsulta}</FormAlert>
        <div>
          <label htmlFor="cufe" className="block text-sm font-medium text-neutralCustom-600 mb-1">
            CUFE de la factura <span className="text-fiscal-danger" aria-hidden="true">*</span>
          </label>
          <textarea
            id="cufe"
            rows={3}
            maxLength={200}
            spellCheck={false}
            value={cufe}
            onChange={(e) => {
              // Al copiarlo de un PDF suele venir partido en varias líneas.
              const valor = e.target.value.replace(/\s/g, "");
              setCufe(valor);
              setError(validar(valor));
            }}
            className={`field w-full h-auto font-mono break-all ${error ? "border-fiscal-danger field-invalid" : ""}`}
            {...fieldA11y("cufe", error)}
          />
          <FieldError fieldId="cufe">{error}</FieldError>
          {!error && <p className="mt-1 text-xs text-neutralCustom-500">Está en el PDF de la factura, cerca del código QR.</p>}
        </div>
        <AccionesFormulario onCancelar={() => navigate("/purchases")} guardando={consultando} texto="Traer factura" />
        <p className="text-sm text-neutralCustom-500">
          ¿No es electrónica?{" "}
          <Button variant="link" onClick={() => navigate("/purchases/new")}>Escríbela a mano</Button>
        </p>
      </form>
    </InventarioLayout>
  );
}
