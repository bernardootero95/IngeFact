import { Link } from "react-router-dom";
import { Button } from "@ingefact/ui";

function MarcaPaso({ hecho, omitido }) {
  if (hecho) {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
        </svg>
      </span>
    );
  }
  if (omitido) {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-neutralCustom-300 text-neutralCustom-400">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor">
          <path strokeLinecap="round" strokeWidth={3} d="M6 12h12" />
        </svg>
      </span>
    );
  }
  return <span aria-hidden="true" className="h-6 w-6 shrink-0 rounded-full border-2 border-neutralCustom-300" />;
}

const ESTADO_SR = { hecho: " (hecho)", omitido: " (omitido)", pendiente: " (pendiente)" };

const estadoDe = (paso) => (paso.hecho ? "hecho" : paso.omitido ? "omitido" : "pendiente");

const ESTILO_TITULO = {
  hecho: "text-neutralCustom-500 line-through",
  omitido: "text-neutralCustom-500",
  pendiente: "text-neutralCustom-800",
};

/** Una fila del checklist: marca, título y acciones (Ir / Omitir / Deshacer). */
export default function PasoChecklist({ paso, guardando, ocupado, onOmitir, onRestaurar }) {
  const estado = estadoDe(paso);
  const titulo = paso.titulo.toLowerCase();

  return (
    <li className="flex min-h-[44px] items-center gap-3 py-3">
      <MarcaPaso hecho={paso.hecho} omitido={paso.omitido} />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium ${ESTILO_TITULO[estado]}`}>
          {paso.titulo}
          <span className="sr-only">{ESTADO_SR[estado]}</span>
        </p>
        {estado === "pendiente" && <p className="text-sm text-neutralCustom-500">{paso.ayuda}</p>}
        {estado === "omitido" && <p className="text-sm text-neutralCustom-500">Omitido. Puedes retomarlo cuando quieras.</p>}
        {estado === "pendiente" && !paso.omitible && (
          <p className="text-xs font-medium text-neutralCustom-600">Obligatorio</p>
        )}
      </div>

      {estado === "pendiente" && (
        <div className="flex shrink-0 items-center gap-1">
          {paso.omitible && (
            <Button variant="ghost" size="sm" loading={guardando} disabled={ocupado} onClick={() => onOmitir(paso.id)}>
              Omitir<span className="sr-only"> {titulo}</span>
            </Button>
          )}
          <Link
            to={paso.ruta}
            className="rounded-brand-md px-2 py-1 text-sm font-medium text-brand-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            Ir<span className="sr-only"> a {titulo}</span>
          </Link>
        </div>
      )}
      {estado === "omitido" && (
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0"
          loading={guardando}
          disabled={ocupado}
          onClick={() => onRestaurar(paso.id)}
        >
          Deshacer<span className="sr-only"> omitir {titulo}</span>
        </Button>
      )}
    </li>
  );
}
