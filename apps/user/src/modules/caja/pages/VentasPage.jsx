import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { listVentas } from "@ingefact/core-api";
import { ClickableRow } from "@ingefact/ui";
import { fechaHora, pesos } from "../../inventory/inventario";
import { useCaja } from "../CajaContext";
import EstadoBadge from "../components/EstadoBadge";
import ListaPaginada from "../components/ListaPaginada";
import Seccion from "../components/Seccion";
import { FILTROS_VENTA, estadoDe, tipoDe } from "../ventas";

const ESPERA_MS = 300;
const COLUMNAS = [{ titulo: "Número" }, { titulo: "Cliente" }, { titulo: "Fecha" }, { titulo: "DIAN" }, { titulo: "Total", derecha: true }];

function Venta({ venta }) {
  const ruta = `/caja/ventas/${venta.id}`;
  return (
    <ClickableRow to={ruta} className="hover:bg-neutralCustom-50 transition-colors">
      <td className="px-4 py-3 whitespace-nowrap">
        <ClickableRow.Link to={ruta} className="font-medium text-neutralCustom-800">{venta.numero}</ClickableRow.Link>
        <span className="block text-xs text-neutralCustom-500">{tipoDe(venta)}</span>
      </td>
      <td className="px-4 py-3">{venta.cliente}</td>
      <td className="px-4 py-3 whitespace-nowrap">{fechaHora(venta.creado)}</td>
      <td className="px-4 py-3"><EstadoBadge estado={estadoDe(venta)} /></td>
      <td className="px-4 py-3 text-right tabular-nums font-medium text-neutralCustom-800">
        {pesos(venta.total)}
        {venta.a_credito > 0 && <span className="block text-xs font-normal text-neutralCustom-500">A crédito {pesos(venta.a_credito)}</span>}
      </td>
    </ClickableRow>
  );
}

export default function VentasPage() {
  const { estado } = useCaja();
  const [parametros, setParametros] = useSearchParams();
  const pedido = parametros.get("filtro");
  const filtro = FILTROS_VENTA.some((f) => f.id === pedido) ? pedido : "todas";
  const buscado = parametros.get("buscar") ?? "";
  const [texto, setTexto] = useState(buscado);

  const poner = useCallback(
    (cambios) =>
      setParametros((actuales) => {
        const nuevos = { filtro: actuales.get("filtro"), buscar: actuales.get("buscar"), ...cambios };
        return Object.fromEntries(Object.entries(nuevos).filter(([, valor]) => valor));
      }, { replace: true }),
    [setParametros],
  );
  useEffect(() => {
    if (texto.trim() === buscado) return undefined;
    const espera = setTimeout(() => poner({ buscar: texto.trim() }), ESPERA_MS);
    return () => clearTimeout(espera);
  }, [texto, buscado, poner]);

  const pedir = useCallback((pagina) => listVentas({ filtro, search: buscado, pagina }), [filtro, buscado]);

  return (
    <Seccion titulo="Ventas" subtitulo="Ábrelas para reimprimir o corregir.">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filtrar ventas" className="flex flex-wrap gap-2">
          {FILTROS_VENTA.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={filtro === id} onClick={() => poner({ filtro: id === "todas" ? null : id })}
              className={`h-[38px] px-3 rounded-brand-md border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${
                filtro === id ? "border-brand-600 bg-brand-50 text-brand-700" : "border-neutralCustom-200 bg-white text-neutralCustom-600 hover:bg-neutralCustom-50"
              }`}>
              {label}{id === "por_corregir" && estado.por_corregir > 0 && ` (${estado.por_corregir})`}
            </button>
          ))}
        </div>
        <input type="search" aria-label="Buscar por número o cliente" placeholder="Número o cliente" maxLength={100} value={texto}
          onChange={(e) => setTexto(e.target.value)} className="field w-full sm:w-64" />
      </div>
      <ListaPaginada pedir={pedir} columnas={COLUMNAS} vacio={buscado || filtro !== "todas" ? "Ninguna venta coincide." : "Aún no hay ventas."}>
        {(venta) => <Venta key={venta.id} venta={venta} />}
      </ListaPaginada>
    </Seccion>
  );
}
