import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { importarClientes, revisarImportacionClientes } from "@ingefact/core-api";
import { Button } from "@ingefact/ui";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";
import { leerComoBase64 } from "../../../utils/archivos";
import ElegirArchivoClientes from "../components/ElegirArchivoClientes";
import FilasConError from "../components/FilasConError";
import RevisionClientes from "../components/RevisionClientes";
import { contarClientes, textoExistentes, tituloResultado, validarArchivoClientes } from "../importacionClientes";

const ACCIONES = "flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t border-neutralCustom-100";

/**
 * Importación de clientes desde Excel. Pasos: elegir el archivo -> revisar
 * qué se va a importar -> importar -> resultado.
 */
export default function CustomersImportPage() {
  const navigate = useNavigate();
  const [archivo, setArchivo] = useState(null);
  const [revision, setRevision] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const handleArchivo = async (file) => {
    const mensaje = validarArchivoClientes(file);
    setError(mensaje);
    if (mensaje) return;

    setOcupado(true);
    try {
      const nuevo = { nombre_archivo: file.name, contenido_base64: await leerComoBase64(file) };
      setRevision(await revisarImportacionClientes(nuevo));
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
      setResultado(await importarClientes(archivo));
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
              <Button onClick={() => navigate("/customers")} variant="link" disabled={ocupado}>
                Clientes
              </Button>
              <span aria-hidden="true">/</span>
              <span>Importar</span>
            </div>
            <h2 className="text-lg font-medium text-neutralCustom-800">Importar clientes desde Excel</h2>
          </div>
        </header>

        <div className="p-4 md:p-8 flex-1 overflow-y-auto">
          <section className="max-w-3xl mx-auto bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6 space-y-6">
            {resultado ? (
              <>
                <div role="status">
                  <p className="text-base font-semibold text-neutralCustom-800">
                    {tituloResultado(resultado.importados)}
                  </p>
                  {resultado.existentes > 0 && (
                    <p className="mt-1 text-sm text-neutralCustom-600">{textoExistentes(resultado.existentes)}</p>
                  )}
                </div>
                <FilasConError filas={resultado.con_error} />
                <div className={ACCIONES}>
                  <Button variant="ghost" onClick={reiniciar}>
                    Importar otro archivo
                  </Button>
                  <Button variant="primary" onClick={() => navigate("/customers")}>
                    Ir a clientes
                  </Button>
                </div>
              </>
            ) : revision ? (
              <>
                <RevisionClientes revision={revision} nombreArchivo={archivo.nombre_archivo} />
                {error && (
                  <p role="alert" className="p-3 bg-red-50 border border-fiscal-danger text-fiscal-danger text-sm rounded-brand-md">
                    No se pudieron importar los clientes: {error}
                  </p>
                )}
                <div className={ACCIONES}>
                  <Button variant="ghost" onClick={reiniciar} disabled={ocupado}>
                    Elegir otro archivo
                  </Button>
                  {revision.nuevos.length > 0 && (
                    <Button variant="primary" onClick={handleImportar} loading={ocupado}>
                      Importar {contarClientes(revision.nuevos.length)}
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <ElegirArchivoClientes onArchivo={handleArchivo} error={error} ocupado={ocupado} />
            )}
          </section>
        </div>
        <Footer />
      </main>
    </div>
  );
}
