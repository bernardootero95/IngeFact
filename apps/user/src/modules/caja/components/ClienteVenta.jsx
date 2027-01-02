import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { listClientes } from "@ingefact/core-api";
import { Button } from "@ingefact/ui";
import { CONSUMIDOR_FINAL } from "../carrito";

const ESPERA_MS = 250;
const MAX_VISIBLES = 8;

function BuscarCliente({ onElegir, onCancelar, conConsumidorFinal, volverA }) {
  const navigate = useNavigate();
  const [texto, setTexto] = useState("");
  const [respuesta, setRespuesta] = useState(null);
  const [error, setError] = useState(null);
  const turno = useRef(0);

  useEffect(() => {
    const mio = ++turno.current;
    const espera = setTimeout(() => {
      listClientes(texto.trim())
        .then((lista) => {
          if (mio !== turno.current) return;
          setRespuesta({ texto, lista: lista.filter((c) => c.numero_identificacion !== CONSUMIDOR_FINAL) });
          setError(null);
        })
        .catch((err) => mio === turno.current && setError(err.message));
    }, texto ? ESPERA_MS : 0);
    return () => clearTimeout(espera);
  }, [texto]);

  const clientes = respuesta?.lista;
  const teclas = (e) => {
    if (e.key === "Escape") onCancelar();
    if (e.key !== "Enter" || e.target.id !== "buscar-cliente") return;
    // Esto vive dentro del cobro: Enter elige al único que coincide, nunca cobra.
    e.preventDefault();
    if (respuesta?.texto === texto && texto.trim() && clientes.length === 1) onElegir(clientes[0]);
  };

  return (
    <div className="space-y-2" onKeyDown={teclas}>
      <label htmlFor="buscar-cliente" className="sr-only">Buscar cliente por nombre o identificación</label>
      <input id="buscar-cliente" type="search" autoFocus autoComplete="off" maxLength={100} value={texto}
        onChange={(e) => setTexto(e.target.value)} placeholder="Nombre o identificación" className="field w-full" />
      {error && <p role="alert" className="text-sm text-fiscal-danger">No se pudo buscar: {error}</p>}
      <ul className="max-h-56 overflow-y-auto divide-y divide-neutralCustom-100 border border-neutralCustom-100 rounded-brand-md">
        {(clientes ?? []).slice(0, MAX_VISIBLES).map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onElegir(c)}
              className="w-full text-left px-3 py-2 min-h-11 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400">
              <span className="block text-sm text-neutralCustom-800">{c.nombre}</span>
              <span className="block text-xs text-neutralCustom-500">{c.numero_identificacion}</span>
            </button>
          </li>
        ))}
        {clientes?.length === 0 && <li className="px-3 py-3 text-sm text-neutralCustom-500">Ningún cliente coincide.</li>}
        {clientes?.length > MAX_VISIBLES && (
          <li className="px-3 py-2 text-xs text-neutralCustom-500">Hay {clientes.length - MAX_VISIBLES} más: escribe para encontrarlos.</li>
        )}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => navigate("/customers/new", { state: { returnTo: volverA } })}>Crear cliente</Button>
        {conConsumidorFinal && <Button size="sm" onClick={() => onElegir(null)}>Consumidor final</Button>}
        <Button size="sm" variant="ghost" onClick={onCancelar}>Cancelar</Button>
      </div>
    </div>
  );
}

/** A nombre de quién sale la venta; sin elegir, consumidor final. */
export default function ClienteVenta({ cliente, onCambiar, volverA = "/caja", conConsumidorFinal = true }) {
  const [buscando, setBuscando] = useState(false);
  if (buscando) {
    const elegir = (c) => {
      onCambiar(c && { id: c.id, nombre: c.nombre, identificacion: c.numero_identificacion });
      setBuscando(false);
    };
    return <BuscarCliente onElegir={elegir} onCancelar={() => setBuscando(false)} conConsumidorFinal={conConsumidorFinal} volverA={volverA} />;
  }
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs text-neutralCustom-500">Cliente</p>
        <p className="text-sm font-medium text-neutralCustom-800 truncate">{cliente?.nombre ?? "Consumidor final"}</p>
      </div>
      <Button size="sm" onClick={() => setBuscando(true)}>Cambiar</Button>
    </div>
  );
}
