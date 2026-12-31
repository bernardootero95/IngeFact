import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";
import ResolutionPanel from "./ResolutionPanel";
import SupportDocumentResolutionPanel from "./SupportDocumentResolutionPanel";
import PuntoVentaResolutionPanel from "./PuntoVentaResolutionPanel";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import { PUNTO_VENTA, paqueteDe, soloPuntoVenta } from "../../plan/planEstado";

const TABS_OFICINA = [
  { id: "facturacion", label: "Facturación electrónica", Panel: ResolutionPanel },
  { id: "documento-soporte", label: "Documento Soporte", Panel: SupportDocumentResolutionPanel },
];

const TAB_PUNTO_VENTA = { id: "punto-de-venta", label: "Punto de venta", Panel: PuntoVentaResolutionPanel };

/** Cada empresa ve las resoluciones de los paquetes que tiene. */
function tabsDe(empresa) {
  if (soloPuntoVenta(empresa)) return [TAB_PUNTO_VENTA];
  return paqueteDe(empresa, PUNTO_VENTA) ? [...TABS_OFICINA, TAB_PUNTO_VENTA] : TABS_OFICINA;
}

export default function ResolutionsSettingsPage() {
  const { empresa } = useCurrentEmpresa();
  const TABS = tabsDe(empresa);
  const DEFAULT_TAB = TABS[0].id;
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const activeTab = TABS.some((tab) => tab.id === requestedTab) ? requestedTab : DEFAULT_TAB;

  // En pantallas angostas las pestañas se desplazan: que la activa siempre se vea.
  const activeTabRef = useRef(null);
  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTab]);

  const selectTab = (tabId) => {
    setSearchParams(tabId === DEFAULT_TAB ? {} : { tab: tabId }, { replace: true });
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />

      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="min-h-16 py-2 md:py-0 md:h-16 bg-white border-b border-neutralCustom-100 flex items-center justify-between gap-3 px-4 md:px-8 shrink-0">
          <div>
            <h2 className="text-lg font-medium text-neutralCustom-800">Resoluciones DIAN</h2>
            <p className="hidden sm:block text-xs text-neutralCustom-500">
              Numeración autorizada por la DIAN para cada tipo de documento que emites.
            </p>
          </div>
        </header>

        <div className="px-4 md:px-8 bg-white border-b border-neutralCustom-100 shrink-0">
          <div role="tablist" aria-label="Tipo de resolución" className="flex gap-6 overflow-x-auto">
            {TABS.map((tab) => {
              const selected = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  ref={selected ? activeTabRef : undefined}
                  type="button"
                  role="tab"
                  id={`tab-${tab.id}`}
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  onClick={() => selectTab(tab.id)}
                  className={`shrink-0 whitespace-nowrap py-3 text-sm font-medium border-b-2 transition-colors ${
                    selected
                      ? "border-brand-600 text-brand-600"
                      : "border-transparent text-neutralCustom-500 hover:text-neutralCustom-800"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 md:p-8 flex-1 overflow-y-auto">
          {/* Todos los paneles quedan montados y solo se oculta el inactivo: asi
              cambiar de pestana no pierde lo que se este editando. */}
          {TABS.map(({ id, Panel }) => (
            <div key={id} role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={id !== activeTab}>
              <Panel />
            </div>
          ))}
        </div>
        <Footer />
      </main>
    </div>
  );
}
