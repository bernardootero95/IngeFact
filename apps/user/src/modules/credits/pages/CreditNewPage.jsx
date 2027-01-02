import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { listClientes } from "@ingefact/core-api";
import { Button, FieldError, FormSkeleton, SearchableSelect } from "@ingefact/ui";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import InventarioLayout from "../../inventory/components/InventarioLayout";

const nombreYDocumento = (opcion) => `${opcion.value} · ${opcion.documento}`;

/** Elegir a quién se le da crédito; el cupo y el plazo se ponen en su página. */
export default function CreditNewPage() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [clientes, setClientes] = useState(null);
  const [error, setError] = useState(null);
  const [clienteId, setClienteId] = useState("");
  const [falta, setFalta] = useState("");

  const cargar = useCallback(() => {
    setError(null);
    listClientes()
      .then((lista) => setClientes(lista.map((c) => ({ code: c.id, value: c.nombre, documento: c.numero_identificacion }))))
      .catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  // Recién creado desde aquí: se sigue con él.
  useEffect(() => {
    if (state?.newClienteId) navigate(`/credits/${state.newClienteId}`, { replace: true });
  }, [state, navigate]);

  const continuar = (e) => {
    e.preventDefault();
    if (clienteId) navigate(`/credits/${clienteId}`);
    else setFalta("Elige el cliente.");
  };

  return (
    <InventarioLayout titulo="Dar crédito a un cliente" ruta={[{ label: "Créditos", to: "/credits" }]} actual="Nuevo">
      <div className="max-w-xl bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
        {error ? (
          <ErrorDeCarga onReintentar={cargar}>No se pudieron cargar los clientes: {error}</ErrorDeCarga>
        ) : !clientes ? (
          <FormSkeleton label="Cargando clientes..." />
        ) : (
          <form onSubmit={continuar} noValidate className="space-y-4">
            <div>
              <div className="mb-1 flex items-center justify-between gap-3">
                <label htmlFor="cliente" className="text-sm font-medium text-neutralCustom-600">
                  Cliente <span className="text-fiscal-danger" aria-hidden="true">*</span><span className="sr-only"> (obligatorio)</span>
                </label>
                <Button variant="link" onClick={() => navigate("/customers/new", { state: { returnTo: "/credits/new" } })}>
                  Crear cliente
                </Button>
              </div>
              <SearchableSelect
                id="cliente"
                options={clientes}
                value={clienteId}
                onChange={(id) => {
                  setClienteId(id);
                  setFalta("");
                }}
                formatOption={nombreYDocumento}
                placeholder="Busca por nombre o documento..."
                error={falta}
              />
              <FieldError fieldId="cliente">{falta}</FieldError>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <Button variant="ghost" onClick={() => navigate("/credits")}>Cancelar</Button>
              <Button type="submit" variant="primary">Continuar</Button>
            </div>
          </form>
        )}
      </div>
    </InventarioLayout>
  );
}
