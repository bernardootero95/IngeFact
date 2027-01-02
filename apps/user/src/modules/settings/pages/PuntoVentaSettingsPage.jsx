import { useCallback, useEffect, useState } from "react";
import { getConfiguracionPuntoVenta } from "@ingefact/core-api";
import { FormSkeleton, ToastAlert } from "@ingefact/ui";
import { AvisoSoloLectura, ErrorDeCarga } from "../../inventory/components/Avisos";
import InventarioLayout from "../../inventory/components/InventarioLayout";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import { useSoloLectura } from "../../inventory/components/useSoloLectura";
import ControlCreditoCard from "../components/ControlCreditoCard";
import RemisionesCard from "../components/RemisionesCard";

export default function PuntoVentaSettingsPage() {
  const soloLectura = useSoloLectura();
  const { refetch } = useCurrentEmpresa();
  const [config, setConfig] = useState(null);
  const [error, setError] = useState(null);
  const [mensaje, setMensaje] = useState(null);

  const cargar = useCallback(() => {
    setError(null);
    getConfiguracionPuntoVenta().then(setConfig).catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const alCambiar = (nueva, texto) => {
    setConfig(nueva);
    setMensaje(texto);
    // El menú y las facturas dependen de la empresa; si falla, se corrige al recargar.
    refetch().catch(() => {});
  };

  return (
    <InventarioLayout titulo="Punto de venta" subtitulo="Cómo vendes en la caja y a crédito.">
      {soloLectura && (
        <AvisoSoloLectura>Tu plan de Punto de venta venció. Renuévalo para cambiar esta configuración.</AvisoSoloLectura>
      )}
      {error ? (
        <ErrorDeCarga onReintentar={cargar}>No se pudo cargar la configuración: {error}</ErrorDeCarga>
      ) : !config ? (
        <FormSkeleton label="Cargando configuración..." />
      ) : (
        <div className="space-y-6">
          <ControlCreditoCard config={config} soloLectura={soloLectura} onCambio={alCambiar} />
          <RemisionesCard config={config} soloLectura={soloLectura} onCambio={alCambiar} />
        </div>
      )}
      <ToastAlert message={mensaje} type="success" onClose={() => setMensaje(null)} />
    </InventarioLayout>
  );
}
