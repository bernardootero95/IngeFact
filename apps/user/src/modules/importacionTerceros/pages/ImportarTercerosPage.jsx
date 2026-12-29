import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@ingefact/ui";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";
import { leerComoBase64 } from "../../../utils/archivos";
import ElegirArchivo from "../components/ElegirArchivo";
import FilasConError from "../components/FilasConError";
import RevisionArchivo from "../components/RevisionArchivo";
import { conMayuscula, contar, textoExistentes, tituloResultado, validarArchivo } from "../importacionTerceros";

const ACCIONES = "flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t border-neutralCustom-100";

/**
 * Importación de terceros desde Excel. Pasos: elegir el archivo -> revisar
 * qué se va a importar -> importar -> resultado. `tipo` es
 * { singular, plural, ruta, descargarPlantilla, revisar, importar }.
 */
export default function ImportarTercerosPage({ tipo }) {
  const navigate = useNavigate();
  const [archivo, setArchivo] = useState(null);
  const [revision, setRevision] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const handleArchivo = async (file) => {
    const mensaje = validarArchivo(tipo, file);
    setError(mensaje);
    if (mensaje) return;

    setOcupado(true);
    try {
      const nuevo = { nombre_archivo: file.name, contenido_base64: await leerComoBase64(file) };
      setRevision(await tipo.revisar(nuevo));
      setArchivo(nuevo);
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  };

  const handleImportar = async () => {
    setOcupado(true);
    setError("");
    try {
      setResultado(await tipo.importar(archivo));
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  };

  const reiniciar = () => {
    setArchivo(null);
    setRevision(null);
    setResultado(null);
    setError("");
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />

      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="min-h-16 py-2 md:py-0 md:h-16 bg-white border-b border-neutralCustom-100 flex items-center justify-between gap-3 px-4 md:px-8 shrink-0">
          <div>
            <div className="flex items-center gap-2 text-xs text-neutralCustom-500 mb-0.5">
              <Button onClick={() => navigate(tipo.ruta)} variant="link" disabled={ocupado}>
                {conMayuscula(tipo.plural)}
              </Button>
              <span aria-hidden="true">/</span>
              <span>Importar</span>
            </div>
            <h2 className="text-lg font-medium text-neutralCustom-800">Importar {tipo.plural} desde Excel</h2>
          </div>
        </header>

        <div className="p-4 md:p-8 flex-1 overflow-y-auto">
          <section className="max-w-3xl mx-auto bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6 space-y-6">
            {resultado ? (
              <>
                <div role="status">
                  <p className="text-base font-semibold text-neutralCustom-800">
                    {tituloResultado(tipo, resultado.importados)}
                  </p>
                  {resultado.existentes > 0 && (
                    <p className="mt-1 text-sm text-neutralCustom-600">{textoExistentes(tipo, resultado.existentes)}</p>
                  )}
                </div>
                <FilasConError tipo={tipo} filas={resultado.con_error} />
                <div className={ACCIONES}>
                  <Button variant="ghost" onClick={reiniciar}>
                    Importar otro archivo
                  </Button>
                  <Button variant="primary" onClick={() => navigate(tipo.ruta)}>
                    Ir a {tipo.plural}
                  </Button>
                </div>
              </>
            ) : revision ? (
              <>
                <RevisionArchivo tipo={tipo} revision={revision} nombreArchivo={archivo.nombre_archivo} />
                {error && (
                  <p role="alert" className="p-3 bg-red-50 border border-fiscal-danger text-fiscal-danger text-sm rounded-brand-md">
                    No se pudieron importar los {tipo.plural}: {error}
                  </p>
                )}
                <div className={ACCIONES}>
                  <Button variant="ghost" onClick={reiniciar} disabled={ocupado}>
                    Elegir otro archivo
                  </Button>
                  {revision.nuevos.length > 0 && (
                    <Button variant="primary" onClick={handleImportar} loading={ocupado}>
                      Importar {contar(tipo, revision.nuevos.length)}
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <ElegirArchivo tipo={tipo} onArchivo={handleArchivo} error={error} ocupado={ocupado} />
            )}
          </section>
        </div>
        <Footer />
      </main>
    </div>
  );
}
