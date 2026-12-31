import Footer from "./Footer";
import Sidebar from "./Sidebar";

/** Marco de una pantalla del admin: menú, encabezado con acciones y contenido con scroll. */
export default function AdminLayout({ titulo, descripcion, acciones, children }) {
  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />
      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="min-h-16 py-2 md:py-0 md:h-16 shrink-0 bg-white border-b border-neutralCustom-100 flex items-center justify-between gap-3 px-4 md:px-8">
          <div className="min-w-0">
            <h2 className="text-lg font-medium text-neutralCustom-800">{titulo}</h2>
            {descripcion && <p className="hidden sm:block text-xs text-neutralCustom-500">{descripcion}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">{acciones}</div>
        </header>
        <div className="p-4 md:p-8 flex-1 overflow-y-auto">{children}</div>
        <Footer />
      </main>
    </div>
  );
}
