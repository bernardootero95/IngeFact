import { useNavigate } from "react-router-dom";
import { Button } from "@ingefact/ui";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";

/** Marco del formulario y del detalle: menu, encabezado con ruta y contenido. */
export default function PantallaCotizacion({ ruta, titulo, children }) {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />
      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="min-h-16 py-2 md:py-0 md:h-16 bg-white border-b border-neutralCustom-100 flex items-center px-4 md:px-8 shrink-0">
          <div>
            <div className="flex items-center gap-2 text-xs text-neutralCustom-500 mb-0.5">
              <Button onClick={() => navigate("/quotes")} variant="link">
                Cotizaciones
              </Button>
              <span aria-hidden="true">/</span>
              <span>{ruta}</span>
            </div>
            <h2 className="text-lg font-medium text-neutralCustom-800">{titulo}</h2>
          </div>
        </header>
        <div className="p-4 md:p-8 flex-1 overflow-y-auto">{children}</div>
        <Footer />
      </main>
    </div>
  );
}
