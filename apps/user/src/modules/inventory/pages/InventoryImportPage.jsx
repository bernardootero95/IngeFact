import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { descargarPlantillaInventario, importarInventario, revisarImportacionInventario } from "@ingefact/core-api";
import { Button, FormAlert } from "@ingefact/ui";
import { leerComoBase64 } from "../../../utils/archivos";
import ElegirArchivo from "../../importacionTerceros/components/ElegirArchivo";
import FilasConError from "../../importacionTerceros/components/FilasConError";
import { validarArchivo } from "../../importacionTerceros/importacionTerceros";
import InventarioLayout from "../components/InventarioLayout";
import RevisionInventario from "../components/RevisionInventario";
import { useSoloLectura } from "../components/useSoloLectura";

const PRODUCTOS = {
  singular: "producto",
  plural: "productos",
  ayuda: "Descarga la plantilla: ya trae tus productos sin control. Escribe cuántas unidades hay y cuánto te costó cada una.",
  archivoPlantilla: "existencias-iniciales-ingefact.xlsx",
  descargarPlantilla: descargarPlantillaInventario,
};
const ACCIONES = "flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t border-neutralCustom-100";
const conCodigo = (filas) => filas.map((f) => ({ ...f, numero_identificacion: f.codigo }));

/** Existencias iniciales desde Excel: elegir el archivo, revisar y cargar. */
export default function InventoryImportPage() {
  const navigate = useNavigate();
  const soloLectura = useSoloLectura();
  const [archivo, setArchivo] = useState(null);
  const [revision, setRevision] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  if (soloLectura) return <Navigate to="/inventory" replace />;

  const ejecutar = async (operacion) => {
    setOcupado(true);
    setError("");
    try {
      await operacion();
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  };
  const elegir = (file) => {
    const mensaje = validarArchivo(PRODUCTOS, file);
    if (mensaje) return setError(mensaje);
    return ejecutar(async () => {
      const nuevo = { nombre_archivo: file.name, contenido_base64: await leerComoBase64(file) };
      setRevision(await revisarImportacionInventario(nuevo));
      setArchivo(nuevo);
    });
  };
  const reiniciar = () => {
    setArchivo(null);
    setRevision(null);
    setResultado(null);
    setError("");
  };

  return (
    <InventarioLayout titulo="Cargar existencias desde Excel" ruta={[{ label: "Inventario", to: "/inventory" }]} actual="Cargar Excel">
      <section className="max-w-3xl mx-auto bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6 space-y-6">
        {resultado ? (
          <>
            <p role="status" className="text-base font-semibold text-neutralCustom-800">
              {resultado.importados === 1
                ? "1 producto empezó a manejar existencias"
                : `${resultado.importados} productos empezaron a manejar existencias`}
            </p>
            <FilasConError tipo={PRODUCTOS} filas={conCodigo(resultado.con_error)} />
            <div className={ACCIONES}>
              <Button variant="ghost" onClick={reiniciar}>Cargar otro archivo</Button>
              <Button variant="primary" onClick={() => navigate("/inventory")}>Ir a Inventario</Button>
            </div>
          </>
        ) : revision ? (
          <>
            <RevisionInventario revision={revision} nombreArchivo={archivo.nombre_archivo} />
            <FilasConError tipo={PRODUCTOS} filas={conCodigo(revision.con_error)} />
            <FormAlert>{error && `No se pudieron cargar las existencias: ${error}`}</FormAlert>
            <div className={ACCIONES}>
              <Button variant="ghost" onClick={reiniciar} disabled={ocupado}>Elegir otro archivo</Button>
              {revision.nuevos.length > 0 && (
                <Button
                  variant="primary"
                  loading={ocupado}
                  onClick={() => ejecutar(async () => setResultado(await importarInventario(archivo)))}
                >
                  Cargar existencias
                </Button>
              )}
            </div>
          </>
        ) : (
          <ElegirArchivo tipo={PRODUCTOS} onArchivo={elegir} error={error} ocupado={ocupado} />
        )}
      </section>
    </InventarioLayout>
  );
}
