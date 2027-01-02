import { useEffect, useRef } from "react";
import { Button, ConfirmPopover } from "@ingefact/ui";
import { pesos } from "../../inventory/inventario";
import { useCaja } from "../CajaContext";
import { actualizarConCatalogo, cambiarLinea, cuentaCarrito, errorCarrito, errorDescuento, quitarLinea } from "../carrito";
import CampoDescuento from "./CampoDescuento";
import ClienteVenta from "./ClienteVenta";
import LineaCarrito from "./LineaCarrito";

function Lineas({ carrito, setCarrito }) {
  const lista = useRef(null);
  const { ultima } = carrito;
  useEffect(() => {
    // Solo cuando la lista tiene su propia barra: en el celular movería toda la página.
    const { scrollHeight, clientHeight } = lista.current;
    if (!ultima || scrollHeight <= clientHeight) return;
    lista.current.querySelector(`[data-linea="${ultima.clave}"]`)?.scrollIntoView({ block: "nearest" });
  }, [ultima]);

  return (
    <ul ref={lista} aria-label="Productos de la venta" className="flex-1 min-h-0 lg:overflow-y-auto divide-y divide-neutralCustom-100">
      {carrito.lineas.map((linea) => (
        <LineaCarrito
          key={linea.clave}
          linea={linea}
          lineas={carrito.lineas}
          onCambiar={(cambios) => setCarrito((c) => cambiarLinea(c, linea.clave, cambios))}
          onQuitar={() => setCarrito((c) => quitarLinea(c, linea.clave))}
          onProductoActualizado={(producto) =>
            setCarrito((c) => ({
              ...c,
              lineas: c.lineas.map((l) =>
                l.producto_id === producto.id ? actualizarConCatalogo({ lineas: [l] }, [producto]).lineas[0] : l,
              ),
            }))
          }
        />
      ))}
    </ul>
  );
}

export default function Carrito({ onCobrar }) {
  const { estado, carrito, setCarrito, vaciar } = useCaja();
  const { subtotal, descuento, total } = cuentaCarrito(carrito);
  const vacio = carrito.lineas.length === 0;
  const error = errorCarrito(carrito, { bloqueaSinExistencias: estado.bloquea_sin_existencias });

  return (
    <section id="venta" aria-label="Venta" className="flex flex-col min-h-0 bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm">
      <div className="p-3 border-b border-neutralCustom-100">
        <ClienteVenta cliente={carrito.cliente} onCambiar={(cliente) => setCarrito((c) => ({ ...c, cliente }))} />
      </div>
      {vacio ? (
        <p className="flex-1 flex items-center justify-center p-8 text-center text-sm text-neutralCustom-500">
          Pasa el lector o elige un producto para empezar.
        </p>
      ) : (
        <Lineas carrito={carrito} setCarrito={setCarrito} />
      )}
      <div className="p-3 border-t border-neutralCustom-100 space-y-3">
        {!vacio && (
          <div className="flex items-start justify-between gap-3">
            <div className="w-44">
              <CampoDescuento id="descuento-venta" label="Descuento a toda la venta" descuento={carrito.descuento}
                error={errorDescuento(carrito.descuento, subtotal, descuento)}
                onCambiar={(d) => setCarrito((c) => ({ ...c, descuento: d }))} />
            </div>
            <ConfirmPopover message="¿Vaciar esta venta y empezar de nuevo?" confirmLabel="Vaciar" onConfirm={vaciar}>
              {({ ask }) => <Button size="sm" variant="ghost" onClick={ask} className="mt-5">Vaciar</Button>}
            </ConfirmPopover>
          </div>
        )}
        <div className="hidden lg:flex items-baseline justify-between" aria-live="polite">
          <span className="text-sm text-neutralCustom-600">Total</span>
          <span className="text-3xl font-semibold text-neutralCustom-800 tabular-nums">{pesos(Math.max(total, 0))}</span>
        </div>
        {!vacio && error && <p className="text-sm text-fiscal-danger">{error}</p>}
        <div className="hidden lg:block">
          <Button variant="primary" size="lg" fullWidth disabled={Boolean(error)} onClick={onCobrar} className="text-base">
            Cobrar <kbd className="font-sans text-xs opacity-80">F4</kbd>
          </Button>
        </div>
      </div>
    </section>
  );
}
