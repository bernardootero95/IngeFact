import { useState } from "react";
import { descargarPlantillaClientes } from "@ingefact/core-api";
import { Button } from "@ingefact/ui";
import SelectorExcel from "../../../components/SelectorExcel";
import { guardarArchivo } from "../../../utils/archivos";
import { MAX_MB_ARCHIVO } from "../importacionClientes";

/** Primer paso: descargar la plantilla y subir el Excel lleno. */
export default function ElegirArchivoClientes({ onArchivo, error, ocupado }) {
  const [descargando, setDescargando] = useState(false);
  const [errorPlantilla, setErrorPlantilla] = useState("");

  const bajarPlantilla = async () => {
    setDescargando(true);
    setErrorPlantilla("");
    try {
      guardarArchivo(await descargarPlantillaClientes(), "plantilla-clientes-ingefact.xlsx");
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
          <p>Descarga la plantilla, escribe un cliente por fila y súbela aquí.</p>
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
        titulo="Arrastra aquí el Excel con tus clientes"
        etiqueta="Excel con los clientes"
        textoOcupado="Revisando el archivo..."
        maxMb={MAX_MB_ARCHIVO}
      />
    </>
  );
}
