import { useState } from "react";
import { Button } from "@ingefact/ui";
import SelectorExcel from "../../../components/SelectorExcel";
import { guardarArchivo } from "../../../utils/archivos";
import { MAX_MB_ARCHIVO } from "../importacionTerceros";

/** Primer paso: descargar la plantilla y subir el Excel lleno. */
export default function ElegirArchivo({ tipo, onArchivo, error, ocupado }) {
  const [descargando, setDescargando] = useState(false);
  const [errorPlantilla, setErrorPlantilla] = useState("");

  const bajarPlantilla = async () => {
    setDescargando(true);
    setErrorPlantilla("");
    try {
      guardarArchivo(await tipo.descargarPlantilla(), tipo.archivoPlantilla ?? `plantilla-${tipo.plural}-ingefact.xlsx`);
    } catch (err) {
      setErrorPlantilla(err.message);
    } finally {
      setDescargando(false);
    }
  };

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="text-sm text-neutralCustom-600">
          <p>{tipo.ayuda ?? `Descarga la plantilla, escribe un ${tipo.singular} por fila y súbela aquí.`}</p>
          <p className="mt-1 text-xs text-neutralCustom-500">
            Antes de guardar te mostramos qué se va a importar y qué filas hay que corregir.
          </p>
        </div>
        <Button onClick={bajarPlantilla} loading={descargando} className="shrink-0">
          Descargar plantilla
        </Button>
      </div>
      {errorPlantilla && (
        <p role="alert" className="text-sm text-fiscal-danger">
          No se pudo descargar la plantilla: {errorPlantilla}
        </p>
      )}
      <SelectorExcel
        onArchivo={onArchivo}
        error={error}
        ocupado={ocupado}
        titulo={`Arrastra aquí el Excel con tus ${tipo.plural}`}
        etiqueta={`Excel con los ${tipo.plural}`}
        textoOcupado="Revisando el archivo..."
        maxMb={MAX_MB_ARCHIVO}
      />
    </>
  );
}
