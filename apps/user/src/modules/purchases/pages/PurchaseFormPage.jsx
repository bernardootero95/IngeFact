import { useCallback, useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { eliminarCompra, listProductos, listProveedores } from "@ingefact/core-api";
import { Button, ConfirmPopover, FormSkeleton, ToastAlert } from "@ingefact/ui";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import InventarioLayout from "../../inventory/components/InventarioLayout";
import { useSoloLectura } from "../../inventory/components/useSoloLectura";
import CompraElectronicaForm from "../components/CompraElectronicaForm";
import CompraManualForm from "../components/CompraManualForm";
import { useCompra } from "../components/useCompra";

function useCatalogos() {
  const [catalogos, setCatalogos] = useState(null);
  const [error, setError] = useState(null);
  const cargar = useCallback(() => {
    setError(null);
    Promise.all([listProductos(), listProveedores()])
      .then(([productos, proveedores]) => setCatalogos({ productos, proveedores }))
      .catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  return { catalogos, error, cargar };
}

/** Registrar una compra a mano o completar un borrador. */
export default function PurchaseFormPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const soloLectura = useSoloLectura();
  const { compra, error: errorCompra, cargar: cargarCompra } = useCompra(id);
  const { catalogos, error: errorCatalogos, cargar: cargarCatalogos } = useCatalogos();
  const [errorEliminar, setErrorEliminar] = useState(null);
  const error = errorCompra ?? errorCatalogos;
  if (soloLectura) return <Navigate to={id ? `/purchases/${id}` : "/purchases"} replace />;
  if (compra && compra.estado !== "borrador") return <Navigate to={`/purchases/${id}`} replace />;

  const eliminar = async () => {
    try {
      await eliminarCompra(id);
      navigate("/purchases", { replace: true, state: { hecho: "eliminar" } });
    } catch (err) {
      setErrorEliminar(err.message);
    }
  };

  return (
    <InventarioLayout
      titulo={id ? "Compra en borrador" : "Registrar compra"}
      ruta={[{ label: "Compras", to: "/purchases" }]}
      actual={id ? "Borrador" : "A mano"}
      acciones={
        compra && (
          <ConfirmPopover message="¿Eliminar este borrador? No se puede deshacer." confirmLabel="Eliminar" onConfirm={eliminar}>
            {({ ask }) => <Button variant="danger" onClick={ask}>Eliminar</Button>}
          </ConfirmPopover>
        )
      }
    >
      {error ? (
        <ErrorDeCarga onReintentar={errorCompra ? cargarCompra : cargarCatalogos}>
          No se pudo cargar la compra: {error}
        </ErrorDeCarga>
      ) : !catalogos || (id && !compra) ? (
        <FormSkeleton label="Cargando compra..." />
      ) : compra?.electronica ? (
        <CompraElectronicaForm key={id} compra={compra} productos={catalogos.productos} />
      ) : (
        <CompraManualForm key={id ?? "nueva"} compra={compra} {...catalogos} />
      )}
      <ToastAlert message={errorEliminar} type="error" onClose={() => setErrorEliminar(null)} />
    </InventarioLayout>
  );
}
