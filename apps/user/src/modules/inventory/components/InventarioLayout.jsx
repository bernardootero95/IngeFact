import { Navigate, useNavigate } from "react-router-dom";
import { Button } from "@ingefact/ui";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import { PUNTO_VENTA, paqueteDe } from "../../plan/planEstado";

/**
 * Marco de las pantallas de Inventario. Solo lo ven las empresas con el
 * paquete de Punto de venta. `ruta` son los pasos anteriores: [{ label, to }].
 */
export default function InventarioLayout({ titulo, subtitulo, ruta = [], actual, acciones, children }) {
  const navigate = useNavigate();
  const { empresa, loading } = useCurrentEmpresa();
  if (!loading && empresa && !paqueteDe(empresa, PUNTO_VENTA)) return <Navigate to="/dashboard" replace />;

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />
      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="min-h-16 py-2 bg-white border-b border-neutralCustom-100 flex flex-wrap items-center justify-between gap-3 px-4 md:px-8 shrink-0">
          <div className="min-w-0">
            {ruta.length > 0 && (
              <nav aria-label="Ruta" className="flex flex-wrap items-center gap-2 text-xs text-neutralCustom-500 mb-0.5">
                {ruta.map(({ label, to }) => (
                  <span key={to} className="flex items-center gap-2">
                    <Button onClick={() => navigate(to)} variant="link">
                      {label}
                    </Button>
                    <span aria-hidden="true">/</span>
                  </span>
                ))}
                <span>{actual}</span>
              </nav>
            )}
            <h2 className="text-lg font-medium text-neutralCustom-800 break-words">{titulo}</h2>
            {subtitulo && <p className="hidden sm:block text-xs text-neutralCustom-500">{subtitulo}</p>}
          </div>
          {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
        </header>
        <div className="p-4 md:p-8 flex-1 overflow-y-auto">{children}</div>
        <Footer />
      </main>
    </div>
  );
}
