import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { buscarProductosCaja } from "@ingefact/core-api";
import { Button, TableSkeleton } from "@ingefact/ui";
import { formatearCantidad } from "@ingefact/utils";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import { pesos } from "../../inventory/inventario";

const ESPERA_MS = 250;

function Producto({ producto, onElegir }) {
  const agotado = producto.existencia !== null && producto.existencia <= 0;
  return (
    <li>
      <button
        type="button"
        onClick={() => onElegir(producto)}
        className="w-full h-full min-h-[5.5rem] text-left bg-white border border-neutralCustom-100 rounded-brand-md p-3 flex flex-col justify-between gap-2 transition-colors hover:border-brand-400 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
      >
        <span>
          <span className="block text-sm font-medium text-neutralCustom-800 line-clamp-2 break-words">{producto.nombre}</span>
          <span className="block text-xs text-neutralCustom-500 truncate">{producto.codigo}</span>
        </span>
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-neutralCustom-800 tabular-nums">
            {producto.precio > 0 ? pesos(producto.precio) : "Sin precio"}
          </span>
          {producto.existencia !== null && (
            <span className={`text-xs tabular-nums ${agotado ? "text-fiscal-danger font-medium" : "text-neutralCustom-500"}`}>
              {agotado ? "Agotado" : `Hay ${formatearCantidad(producto.existencia)}`}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/** Busca por nombre o código. El lector escribe el código y Enter: ese producto entra de una vez. */
export default function BuscadorProductos({ campoRef, onElegir }) {
  const navigate = useNavigate();
  const [texto, setTexto] = useState("");
  const [productos, setProductos] = useState(null);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  // Solo cuenta la última búsqueda: las respuestas pueden llegar en desorden.
  const turno = useRef(0);

  const buscar = useCallback((consulta) => {
    const mio = ++turno.current;
    setError(null);
    return buscarProductosCaja(consulta)
      .then((encontrados) => mio === turno.current && setProductos(encontrados))
      .catch((err) => mio === turno.current && setError(err.message));
  }, []);

  useEffect(() => {
    const espera = setTimeout(() => buscar(texto), texto ? ESPERA_MS : 0);
    return () => clearTimeout(espera);
  }, [texto, buscar]);

  // El código que no sirvió queda seleccionado: el siguiente lo reemplaza.
  useEffect(() => {
    if (aviso) campoRef.current?.select();
  }, [aviso, campoRef]);

  const pasar = async (e) => {
    e.preventDefault();
    const codigo = texto.trim();
    if (!codigo) return;
    // Se limpia de una vez para que el siguiente código del lector no se pegue a este.
    setTexto("");
    setAviso(null);
    try {
      const encontrados = await buscarProductosCaja(codigo);
      const exacto = encontrados.find((p) => p.exacto) ?? (encontrados.length === 1 ? encontrados[0] : null);
      if (exacto) {
        onElegir(exacto);
        return;
      }
      if (encontrados.length === 0) setAviso({ codigo, texto: `No hay ningún producto con “${codigo}”.`, crear: true });
      else setAviso({ codigo, texto: `Hay varios productos con “${codigo}”: elige uno.` });
      setTexto((actual) => actual || codigo);
    } catch (err) {
      setAviso({ codigo, texto: `No se pudo buscar “${codigo}”: ${err.message}` });
    }
  };

  const crear = () =>
    navigate("/products/new", {
      state: {
        returnTo: "/caja",
        prefill: /^\d{6,}$/.test(aviso.codigo) ? { codigo_barras: aviso.codigo } : { nombre: aviso.codigo },
      },
    });

  return (
    <section aria-label="Productos" className="flex flex-col min-h-0 gap-3">
      <form onSubmit={pasar} role="search">
        <label htmlFor="buscar-producto" className="sr-only">Buscar producto por nombre o código</label>
        <input
          id="buscar-producto"
          ref={campoRef}
          type="search"
          autoFocus
          autoComplete="off"
          maxLength={100}
          value={texto}
          onChange={(e) => { setTexto(e.target.value); setAviso(null); }}
          placeholder="Pasa el lector o busca por nombre o código"
          className="field field-lg w-full text-base"
        />
      </form>
      <div role="status" className="empty:hidden">
        {aviso && (
          <p className="flex flex-wrap items-center justify-between gap-2 p-3 bg-amber-50 border border-amber-300 text-amber-900 text-sm rounded-brand-md">
            {aviso.texto}
            {aviso.crear && <Button size="sm" onClick={crear}>Crear producto</Button>}
          </p>
        )}
      </div>
      {error ? (
        <ErrorDeCarga onReintentar={() => buscar(texto)}>No se pudieron cargar los productos: {error}</ErrorDeCarga>
      ) : !productos ? (
        <TableSkeleton columns={3} label="Cargando productos..." />
      ) : productos.length === 0 ? (
        <p className="py-10 text-center text-sm text-neutralCustom-500">
          {texto ? "Ningún producto coincide." : "Aún no tienes productos. Créalos en el Catálogo."}
        </p>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 lg:overflow-y-auto lg:min-h-0 p-0.5 content-start">
          {productos.map((p) => <Producto key={p.id} producto={p} onElegir={onElegir} />)}
        </ul>
      )}
    </section>
  );
}
