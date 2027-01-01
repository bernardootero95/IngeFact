import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Button, FormSkeleton, ToastAlert } from "@ingefact/ui";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import InventarioLayout from "../../inventory/components/InventarioLayout";
import { useSoloLectura } from "../../inventory/components/useSoloLectura";
import { fechaHora } from "../../inventory/inventario";
import AnularCompra from "../components/AnularCompra";
import EstadoCompra from "../components/EstadoCompra";
import LineasCompra from "../components/LineasCompra";
import TotalesFactura from "../components/TotalesFactura";
import { useCompra } from "../components/useCompra";
import { dia, numeroDe, resumenDePrecios } from "../compras";

const TARJETA = "bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm";
const contar = (n, texto) => `${n} ${n === 1 ? "producto" : "productos"} ${texto}`;

function Encabezado({ compra }) {
  const { subieron, bajaron } = resumenDePrecios(compra.lineas.map((l) => l.comparacion));
  return (
    <section aria-label="Factura" className={`${TARJETA} p-4 md:p-6 space-y-3`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-semibold text-neutralCustom-800 break-words">{compra.proveedor_nombre}</p>
          <p className="text-sm text-neutralCustom-500">NIT {compra.proveedor_nit} · {dia(compra.fecha)}</p>
        </div>
        <EstadoCompra estado={compra.estado} />
      </div>
      {(subieron > 0 || bajaron > 0) && (
        <p className="text-sm text-neutralCustom-800">
          Frente a la compra anterior:{" "}
          {[
            subieron > 0 && contar(subieron, subieron === 1 ? "subió" : "subieron"),
            bajaron > 0 && contar(bajaron, bajaron === 1 ? "bajó" : "bajaron"),
          ].filter(Boolean).join(" y ")}
          .
        </p>
      )}
      {compra.iva_en_costo && compra.iva > 0 && (
        <p className="text-xs text-neutralCustom-500">
          Tu empresa no es responsable de IVA: el que pagaste hace parte del costo.
        </p>
      )}
      {compra.estado === "anulada" && (
        <p className="text-sm text-neutralCustom-600">
          Anulada el {fechaHora(compra.anulada)}: {compra.motivo_anulacion}
        </p>
      )}
      {compra.notas && <p className="text-sm text-neutralCustom-600 whitespace-pre-line break-words">{compra.notas}</p>}
      {compra.cufe && <p className="text-xs text-neutralCustom-500 break-all">CUFE: {compra.cufe}</p>}
    </section>
  );
}

export default function PurchaseDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { state } = useLocation();
  const soloLectura = useSoloLectura();
  const { compra, setCompra, error, cargar } = useCompra(id);
  const [mensaje, setMensaje] = useState(state?.hecho === "confirmar" ? "Compra confirmada: la mercancía ya está en el inventario." : null);

  return (
    <InventarioLayout
      titulo={compra ? `Compra ${numeroDe(compra)}` : "Compra"}
      ruta={[{ label: "Compras", to: "/purchases" }]}
      actual={compra ? numeroDe(compra) : "Compra"}
      acciones={
        compra?.estado === "borrador" && !soloLectura && (
          <Button variant="primary" onClick={() => navigate(`/purchases/${id}/edit`)}>Continuar</Button>
        )
      }
    >
      {error ? (
        <ErrorDeCarga onReintentar={cargar}>No se pudo cargar la compra: {error}</ErrorDeCarga>
      ) : !compra ? (
        <FormSkeleton label="Cargando compra..." />
      ) : (
        <div className="max-w-5xl mx-auto space-y-6">
          <Encabezado compra={compra} />
          <section aria-label="Productos" className={`${TARJETA} overflow-hidden`}>
            <LineasCompra lineas={compra.lineas} />
            <div className="p-4 md:p-6 border-t border-neutralCustom-100">
              <TotalesFactura compra={compra} />
            </div>
          </section>
          {compra.estado === "confirmada" && !soloLectura && (
            <AnularCompra
              compraId={id}
              onAnulada={(anulada) => {
                setCompra(anulada);
                setMensaje("Compra anulada.");
              }}
            />
          )}
        </div>
      )}
      <ToastAlert message={mensaje} type="success" onClose={() => setMensaje(null)} />
    </InventarioLayout>
  );
}
