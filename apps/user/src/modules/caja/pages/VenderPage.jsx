import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { consultarProductosVigentes, getCliente } from "@ingefact/core-api";
import { useCaja } from "../CajaContext";
import { actualizarConCatalogo, agregarProducto, cuentaCarrito, errorCarrito } from "../carrito";
import AbrirTurno from "../components/AbrirTurno";
import Aviso from "../components/Aviso";
import BarraCobrar from "../components/BarraCobrar";
import BuscadorProductos from "../components/BuscadorProductos";
import Carrito from "../components/Carrito";

/** Al entrar, el carrito guardado toma los precios y existencias de hoy. */
function useCarritoAlDia() {
  const { carrito, setCarrito } = useCaja();
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  const alEntrar = useRef({ carrito, clienteId: state?.newClienteId, productoId: state?.newProductoId });

  useEffect(() => {
    const { carrito: inicial, clienteId, productoId } = alEntrar.current;
    const ids = [...new Set([...inicial.lineas.map((l) => l.producto_id), ...(productoId ? [productoId] : [])])];
    if (ids.length > 0) {
      consultarProductosVigentes(ids)
        .then((productos) => {
          const creado = productos.find((p) => p.id === productoId);
          setCarrito((c) => {
            const alDia = actualizarConCatalogo(c, productos.concat(faltantes(c, ids)));
            return creado ? agregarProducto(alDia, creado) : alDia;
          });
        })
        .catch(() => {}); // Si falla, el servidor revisa los precios al cobrar.
    }
    if (clienteId) {
      getCliente(clienteId)
        .then((c) => setCarrito((actual) => ({ ...actual, cliente: { id: c.id, nombre: c.nombre, identificacion: c.numero_identificacion } })))
        .catch(() => {});
    }
    // Lo que trajo la otra pantalla se usa una sola vez; el aviso del cobro se conserva.
    if (clienteId || productoId) {
      alEntrar.current = { ...alEntrar.current, clienteId: undefined, productoId: undefined };
      navigate(pathname, { replace: true, state: null });
    }
  }, [navigate, pathname, setCarrito]);
}

/** Lo que se agregó mientras se consultaba no se da por eliminado. */
const faltantes = (carrito, consultados) =>
  carrito.lineas
    .filter((l) => !consultados.includes(l.producto_id))
    .map((l) => ({ id: l.producto_id, nombre: l.nombre, precio: l.catalogo, costo: l.costo, existencia: l.existencia }));

function Vender() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const { estado, carrito, setCarrito } = useCaja();
  const campo = useRef(null);
  const [aviso, setAviso] = useState(state?.aviso ?? null);
  useCarritoAlDia();

  const listo = !errorCarrito(carrito, { bloqueaSinExistencias: estado.bloquea_sin_existencias });
  useEffect(() => {
    const atajos = (e) => {
      if (e.key === "F2") {
        e.preventDefault();
        campo.current?.focus();
        campo.current?.select();
      } else if (e.key === "F4" && !e.altKey) {
        e.preventDefault();
        if (listo) navigate("/caja/cobrar");
      }
    };
    window.addEventListener("keydown", atajos);
    return () => window.removeEventListener("keydown", atajos);
  }, [listo, navigate]);

  const elegir = (producto) => {
    setAviso(null);
    setCarrito((c) => agregarProducto(c, producto));
    campo.current?.focus({ preventScroll: true });
  };

  return (
    <div className="p-3 md:p-4 lg:h-full flex flex-col gap-3">
      {estado.turno.de_otro_dia && (
        <Aviso accion={<Link to="/caja/turno" className="font-medium underline underline-offset-2">Ir a cerrarlo</Link>}>
          Este turno quedó abierto desde otro día. Ciérralo y abre uno nuevo para que las cuentas de hoy no se mezclen.
        </Aviso>
      )}
      {estado.motivo_sin_factura && (
        <Aviso>
          {estado.motivo_sin_factura}
          {estado.remisiones_activas && " Mientras tanto puedes vender con remisión."}
        </Aviso>
      )}
      {aviso && <Aviso tono="danger">{aviso}</Aviso>}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_24rem] xl:grid-cols-[minmax(0,1fr)_27rem] gap-4">
        <BuscadorProductos campoRef={campo} onElegir={elegir} />
        <Carrito onCobrar={() => navigate("/caja/cobrar")} />
      </div>
      {carrito.lineas.length > 0 && (
        <BarraCobrar productos={carrito.lineas.length} total={Math.max(cuentaCarrito(carrito).total, 0)} disabled={!listo}
          onVer={() => document.getElementById("venta").scrollIntoView()} onCobrar={() => navigate("/caja/cobrar")} />
      )}
    </div>
  );
}

export default function VenderPage() {
  const { estado } = useCaja();
  return estado.turno && !estado.motivo_sin_venta ? <Vender /> : <AbrirTurno />;
}
