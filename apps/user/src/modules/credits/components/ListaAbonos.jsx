import { useState } from "react";
import { Button } from "@ingefact/ui";
import { pesos } from "../../inventory/inventario";
import { dia } from "../../purchases/compras";
import AnularAbono from "./AnularAbono";

function Abono({ abono, soloLectura, onAnulado }) {
  const [anulando, setAnulando] = useState(false);
  const pagados = abono.aplicaciones.map((a) => `${a.numero || "Sin número"} (${pesos(a.valor)})`).join(", ");
  return (
    <li className="px-6 py-4 text-sm text-neutralCustom-600">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p>
            <span className={`font-medium tabular-nums ${abono.anulado ? "line-through text-neutralCustom-500" : "text-neutralCustom-800"}`}>
              {pesos(abono.valor)}
            </span>{" "}
            · {abono.medio_nombre} · {dia(abono.fecha)}
          </p>
          <p className="text-xs text-neutralCustom-500 break-words">
            {abono.anulado ? `Anulado: ${abono.motivo_anulacion}` : `Pagó ${pagados}`}
            {abono.nota && ` · ${abono.nota}`}
            {abono.usuario && ` · ${abono.usuario}`}
          </p>
        </div>
        {!abono.anulado && !soloLectura && !anulando && (
          <Button variant="link" onClick={() => setAnulando(true)} aria-label={`Anular el abono de ${pesos(abono.valor)}`}>
            Anular
          </Button>
        )}
      </div>
      {anulando && <AnularAbono abono={abono} onCancelar={() => setAnulando(false)} onAnulado={onAnulado} />}
    </li>
  );
}

export default function ListaAbonos({ abonos, soloLectura, onAnulado }) {
  if (abonos.length === 0) return <p className="px-6 pb-6 text-sm text-neutralCustom-500">Todavía no ha hecho abonos.</p>;
  return (
    <ul className="divide-y divide-neutralCustom-100 border-t border-neutralCustom-100">
      {abonos.map((a) => (
        // Al anularlo cambia la clave: la fila vuelve a empezar, sin el formulario abierto.
        <Abono key={`${a.id}${a.anulado}`} abono={a} soloLectura={soloLectura} onAnulado={onAnulado} />
      ))}
    </ul>
  );
}
