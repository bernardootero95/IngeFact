import { useCallback, useEffect, useState } from "react";
import { getConfiguracionPuntoVenta } from "@ingefact/core-api";
import { FormSkeleton, ToastAlert } from "@ingefact/ui";
import { AvisoSoloLectura, ErrorDeCarga } from "../../inventory/components/Avisos";
import InventarioLayout from "../../inventory/components/InventarioLayout";
import { useSoloLectura } from "../../inventory/components/useSoloLectura";
import RemisionesCard from "../components/RemisionesCard";

export default function PuntoVentaSettingsPage() {
  const soloLectura = useSoloLectura();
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

  return (
    <InventarioLayout titulo="Punto de venta" subtitulo="Cómo se vende en tu caja.">
      {soloLectura && (
        <AvisoSoloLectura>Tu plan de Punto de venta venció. Renuévalo para cambiar esta configuración.</AvisoSoloLectura>
      )}
      {error ? (
        <ErrorDeCarga onReintentar={cargar}>No se pudo cargar la configuración: {error}</ErrorDeCarga>
      ) : !config ? (
        <FormSkeleton label="Cargando configuración..." />
      ) : (
        <RemisionesCard
          config={config}
          soloLectura={soloLectura}
          onCambio={(nueva, texto) => {
            setConfig(nueva);
            setMensaje(texto);
          }}
        />
      )}
      <ToastAlert message={mensaje} type="success" onClose={() => setMensaje(null)} />
    </InventarioLayout>
  );
}
