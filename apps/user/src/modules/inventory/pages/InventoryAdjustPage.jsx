import { Navigate, useNavigate, useParams } from "react-router-dom";
import { FormSkeleton } from "@ingefact/ui";
import AjusteForm from "../components/AjusteForm";
import { ErrorDeCarga } from "../components/Avisos";
import InicioForm from "../components/InicioForm";
import InventarioLayout from "../components/InventarioLayout";
import { useExistencia } from "../components/useExistencia";
import { useSoloLectura } from "../components/useSoloLectura";

/** Empezar a contar un producto o ajustar sus existencias. */
export default function InventoryAdjustPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const soloLectura = useSoloLectura();
  const { producto, error, cargar } = useExistencia(id);
  const detalle = `/inventory/${id}`;
  if (soloLectura) return <Navigate to={detalle} replace />;

  const nuevo = producto?.nivel === "sin_control";
  const Formulario = nuevo ? InicioForm : AjusteForm;
  const titulo = nuevo ? "Empezar a contar" : "Ajustar existencias";
  const ruta = [{ label: "Inventario", to: "/inventory" }];
  if (producto && !nuevo) ruta.push({ label: producto.nombre, to: detalle });

  return (
    <InventarioLayout titulo={producto ? producto.nombre : "Existencias"} ruta={ruta} actual={titulo}>
      <section
        aria-label={titulo}
        className="max-w-2xl mx-auto bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6"
      >
        {error ? (
          <ErrorDeCarga onReintentar={cargar}>No se pudo cargar el producto: {error}</ErrorDeCarga>
        ) : !producto ? (
          <FormSkeleton label="Cargando producto..." />
        ) : (
          <>
            <h3 className="mb-4 text-base font-semibold text-neutralCustom-800">{titulo}</h3>
            <Formulario
              producto={producto}
              onGuardado={() => navigate(detalle)}
              onCancelar={() => navigate(nuevo ? "/inventory?filtro=sin_control" : detalle)}
            />
          </>
        )}
      </section>
    </InventarioLayout>
  );
}
