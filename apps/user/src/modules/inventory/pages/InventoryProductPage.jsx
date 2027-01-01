import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { dejarDeControlarExistencia } from "@ingefact/core-api";
import { Button, ConfirmPopover, FormSkeleton, ToastAlert } from "@ingefact/ui";
import { formatearCantidad } from "@ingefact/utils";
import { AvisoSoloLectura, ErrorDeCarga } from "../components/Avisos";
import ExistenciaMinima from "../components/ExistenciaMinima";
import InventarioLayout from "../components/InventarioLayout";
import LotesExistencia from "../components/LotesExistencia";
import MovimientosExistencia from "../components/MovimientosExistencia";
import NivelBadge from "../components/NivelBadge";
import { useExistencia } from "../components/useExistencia";
import { useSoloLectura } from "../components/useSoloLectura";
import PreciosProducto from "../../purchases/components/PreciosProducto";
import { pesos } from "../inventario";

const TARJETA = "bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm";
const SIN_TOAST = { message: null, type: "success" };

function Dato({ label, children }) {
  return (
    <div>
      <dt className="text-xs text-neutralCustom-500">{label}</dt>
      <dd className="mt-0.5 text-base font-semibold tabular-nums text-neutralCustom-800">{children}</dd>
    </div>
  );
}

/** Un producto: cuánto hay, de qué entradas y todo lo que se ha movido. */
export default function InventoryProductPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const soloLectura = useSoloLectura();
  const { producto, setProducto, error, cargar } = useExistencia(id);
  const [toast, setToast] = useState(SIN_TOAST);
  const controlado = producto && producto.nivel !== "sin_control";

  const dejarDeControlar = async () => {
    try {
      await dejarDeControlarExistencia(id);
      navigate("/inventory");
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    }
  };

  return (
    <InventarioLayout
      titulo={producto?.nombre ?? "Producto"}
      ruta={[{ label: "Inventario", to: "/inventory" }]}
      actual={producto?.codigo ?? "Producto"}
      acciones={
        producto && !soloLectura && (
          <Button variant="primary" onClick={() => navigate(`/inventory/${id}/adjust`)}>
            {controlado ? "Ajustar" : "Empezar a contar"}
          </Button>
        )
      }
    >
      {soloLectura && <AvisoSoloLectura />}
      {error ? (
        <ErrorDeCarga onReintentar={cargar}>No se pudo cargar el producto: {error}</ErrorDeCarga>
      ) : !producto ? (
        <FormSkeleton label="Cargando producto..." />
      ) : (
        <div className="max-w-5xl mx-auto space-y-6">
          {controlado && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section aria-label="Existencia" className={`${TARJETA} p-6 space-y-6`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-neutralCustom-500">En existencia</p>
                    <p className="text-3xl font-semibold tabular-nums text-neutralCustom-800">
                      {formatearCantidad(producto.cantidad)}
                    </p>
                  </div>
                  <NivelBadge nivel={producto.nivel} />
                </div>
                {producto.pendientes > 0 && (
                  <p className="p-3 bg-amber-50 border border-amber-300 text-amber-700 text-sm rounded-brand-md">
                    Vendiste {formatearCantidad(producto.pendientes)} sin tenerlas en existencia. Su costo es provisional y
                    se corrige cuando registres la entrada.
                  </p>
                )}
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <Dato label="Valor a su costo">{pesos(producto.valor)}</Dato>
                  <Dato label="Último costo">{pesos(producto.ultimo_costo)}</Dato>
                  <Dato label="Precio sin impuestos">{pesos(producto.precio)}</Dato>
                </dl>
                <ExistenciaMinima
                  key={producto.minima}
                  producto={producto}
                  soloLectura={soloLectura}
                  onGuardado={(nuevo) => {
                    setProducto(nuevo);
                    setToast({ message: "Aviso actualizado.", type: "success" });
                  }}
                  onError={(message) => setToast({ message, type: "error" })}
                />
              </section>
              <section aria-labelledby="lotes" className={`${TARJETA} p-6`}>
                <h3 id="lotes" className="text-base font-semibold text-neutralCustom-800">Lo que hay, por entrada</h3>
                <p className="mt-1 mb-4 text-xs text-neutralCustom-500">Sale primero lo más antiguo, con su propio costo.</p>
                <LotesExistencia lotes={producto.lotes} />
              </section>
            </div>
          )}
          <section aria-labelledby="precios" className={TARJETA}>
            <h3 id="precios" className="px-6 py-4 text-base font-semibold text-neutralCustom-800">Precios de compra</h3>
            <PreciosProducto productoId={id} />
          </section>
          <section aria-labelledby="historial" className={TARJETA}>
            <h3 id="historial" className="px-6 py-4 text-base font-semibold text-neutralCustom-800">Historial</h3>
            <MovimientosExistencia productoId={id} />
          </section>
          {controlado && !soloLectura && (
            <div className="flex justify-end">
              <ConfirmPopover
                message="Tus facturas dejarán de descontar este producto. El historial se conserva y podrás volver a contarlo."
                confirmLabel="Dejar de controlar"
                onConfirm={dejarDeControlar}
              >
                {({ ask }) => (
                  <Button variant="danger" onClick={ask}>
                    Dejar de controlar
                  </Button>
                )}
              </ConfirmPopover>
            </div>
          )}
        </div>
      )}
      <ToastAlert message={toast.message} type={toast.type} onClose={() => setToast(SIN_TOAST)} />
    </InventarioLayout>
  );
}
