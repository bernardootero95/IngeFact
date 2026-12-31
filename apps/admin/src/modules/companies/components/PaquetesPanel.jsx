import { useCallback, useEffect, useState } from "react";
import { listHistorialEmpresa, listVentasEmpresa } from "@ingefact/core-api";
import { Button, Skeleton } from "@ingefact/ui";
import useComision from "../../puntoVenta/useComision";
import { DOCUMENTOS, PUNTO_VENTA } from "../cambioPlan";
import HistorialPanel from "./HistorialPanel";
import PaqueteCard from "./PaqueteCard";
import VentasPlanPanel from "./VentasPlanPanel";

/** Los dos paquetes de la empresa, lo que se le ha vendido y quién lo hizo. */
export default function PaquetesPanel({ empresaId, documentos, puntoVenta, onMensaje }) {
  const comision = useComision();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);

  const cargar = useCallback(() => {
    setError(null);
    Promise.all([listVentasEmpresa(empresaId), listHistorialEmpresa(empresaId)])
      .then(([ventas, historial]) => setDatos({ ventas, historial }))
      .catch((err) => setError(err.message));
  }, [empresaId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const reemplazarVenta = (venta) =>
    setDatos((prev) => ({ ...prev, ventas: prev.ventas.map((v) => (v.id === venta.id ? venta : v)) }));

  if (error) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-brand-md bg-red-50 p-4">
        <p role="alert" className="text-sm text-fiscal-danger">
          No se pudieron cargar los paquetes: {error}
        </p>
        <Button onClick={cargar} variant="danger" size="sm">
          Reintentar
        </Button>
      </div>
    );
  }
  if (!datos) {
    return (
      <div role="status" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <span className="sr-only">Cargando paquetes...</span>
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  const comunes = { empresaId, ventas: datos.ventas, comision };
  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PaqueteCard {...comunes} producto={DOCUMENTOS} paquete={documentos} />
        <PaqueteCard {...comunes} producto={PUNTO_VENTA} paquete={puntoVenta} />
      </div>
      <VentasPlanPanel
        empresaId={empresaId}
        ventas={datos.ventas}
        onActualizada={reemplazarVenta}
        onMensaje={onMensaje}
      />
      <HistorialPanel movimientos={datos.historial} />
    </>
  );
}
