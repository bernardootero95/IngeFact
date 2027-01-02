import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { getVenta, reenviarVenta } from "@ingefact/core-api";
import { Button, FormSkeleton } from "@ingefact/ui";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import { useLogoDocumentos } from "../../../hooks/useLogoDocumentos";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import { pesos } from "../../inventory/inventario";
import { useCaja } from "../CajaContext";
import CorregirVenta from "../components/CorregirVenta";
import EstadoBadge from "../components/EstadoBadge";
import Impresion from "../components/Impresion";
import { useImpresion } from "../preferencias";
import TirillaVenta from "../tirilla/TirillaVenta";
import { esperaDian, estadoDe, tipoDe } from "../ventas";

const CADA_MS = 3000;
const MAX_CONSULTAS = 20;
// Lo que se espera a la DIAN para que la tirilla salga con su código QR.
const ESPERA_PARA_IMPRIMIR_MS = 6000;

/** Carga la venta y, mientras la DIAN no conteste, vuelve a preguntar durante un minuto. */
function useVenta(id) {
  const [venta, setVenta] = useState(null);
  const [error, setError] = useState(null);
  const consultas = useRef(0);

  const cargar = useCallback(() => {
    setError(null);
    return getVenta(id).then(setVenta).catch((err) => setError(err.message));
  }, [id]);
  useEffect(() => {
    consultas.current = 0;
    cargar();
  }, [cargar]);

  useEffect(() => {
    if (!esperaDian(venta) || consultas.current >= MAX_CONSULTAS) return undefined;
    const espera = setTimeout(() => {
      consultas.current += 1;
      getVenta(id).then(setVenta).catch(() => setVenta((v) => ({ ...v })));
    }, CADA_MS);
    return () => clearTimeout(espera);
  }, [id, venta]);

  const poner = (nueva) => {
    consultas.current = 0;
    setVenta(nueva);
  };
  return { venta, error, cargar, poner };
}

/** Imprime sola la venta recién hecha: con el QR si la DIAN contesta pronto; si no, como va. */
function useImprimirAlCobrar(activo, venta) {
  const pendiente = useRef(activo);
  const imprimir = useCallback(() => {
    if (!pendiente.current) return;
    pendiente.current = false;
    window.print();
  }, []);
  const conQr = venta?.cufe && venta?.qr;
  useEffect(() => {
    if (!venta || conQr) return undefined; // Con QR, avisa la imagen cuando ya se ve.
    const espera = setTimeout(imprimir, esperaDian(venta) ? ESPERA_PARA_IMPRIMIR_MS : 100);
    return () => clearTimeout(espera);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cada consulta a la DIAN trae otra `venta` y reiniciaría la espera.
  }, [Boolean(venta), esperaDian(venta), Boolean(conQr), imprimir]);
  return imprimir;
}

function Acciones({ venta, nueva, impresion, onImpresion, onActualizada }) {
  const navigate = useNavigate();
  const [enviando, setEnviando] = useState(false);
  const enviarAhora = async () => {
    setEnviando(true);
    try {
      onActualizada(await reenviarVenta(venta.id));
    } catch {
      // Sigue en la cola: sale sola.
    }
    setEnviando(false);
  };
  return (
    <aside className="print:hidden w-full lg:w-96 bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-4 md:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-neutralCustom-800">{tipoDe(venta)} {venta.numero}</h2>
          <p className="text-sm text-neutralCustom-500">{venta.cliente}</p>
        </div>
        <EstadoBadge estado={estadoDe(venta)} />
      </div>
      {nueva && venta.cambio > 0 && (
        <p className="flex justify-between items-baseline p-3 rounded-brand-md bg-brand-50 text-brand-800">
          <span className="text-sm font-medium">Cambio</span>
          <span className="text-3xl font-semibold tabular-nums">{pesos(venta.cambio)}</span>
        </p>
      )}
      {nueva && <Button autoFocus variant="primary" size="lg" fullWidth className="text-base" onClick={() => navigate("/caja")}>Nueva venta</Button>}
      <Impresion impresion={impresion} onCambiar={onImpresion} conAlCobrar />
      {venta.error_envio && (
        <div className="text-sm text-amber-700 space-y-2">
          <p>{venta.error_envio}</p>
          <Button size="sm" loading={enviando} onClick={enviarAhora}>Enviar ahora</Button>
        </div>
      )}
      {venta.estado_dian === "rechazada" && <CorregirVenta venta={venta} onReenviada={onActualizada} />}
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {!nueva && <Button variant="link" className="min-h-6" onClick={() => navigate("/caja/ventas")}>Todas las ventas</Button>}
        {venta.factura_id && <Button variant="link" className="min-h-6" onClick={() => navigate(`/invoices/${venta.factura_id}`)}>Ver la factura en la oficina</Button>}
      </div>
    </aside>
  );
}

export default function VentaPage() {
  const { id } = useParams();
  const { state } = useLocation();
  const { empresa } = useCurrentEmpresa();
  const { carrito, vaciar, recargar } = useCaja();
  const logo = useLogoDocumentos(empresa);
  const [impresion, setImpresion] = useImpresion();
  const { venta, error, cargar, poner } = useVenta(id);
  const nueva = Boolean(state?.nueva);
  const imprimir = useImprimirAlCobrar(nueva && impresion.alCobrar, venta);

  // Ya quedó registrada: se puede empezar otra.
  const registrada = venta?.id === carrito.id;
  useEffect(() => {
    if (registrada) vaciar();
  }, [registrada, vaciar]);
  // El contador de "por corregir" del menú.
  useEffect(() => {
    if (venta?.estado_dian) recargar();
  }, [venta?.estado_dian, recargar]);

  if (error) return <ErrorDeCarga onReintentar={cargar}>No se pudo cargar la venta: {error}</ErrorDeCarga>;
  if (!venta) return <div className="p-6"><FormSkeleton label="Cargando venta..." /></div>;
  return (
    <div className="p-4 md:p-6 print:p-0 flex flex-col-reverse lg:flex-row items-center lg:items-start justify-center gap-6">
      <div className="p-4 bg-white border border-neutralCustom-100 shadow-sm print:p-0 print:border-0 print:shadow-none max-w-full overflow-x-auto print:overflow-visible">
        <TirillaVenta venta={venta} empresa={empresa} logo={logo} ancho={impresion.ancho} onListo={imprimir} />
      </div>
      <Acciones venta={venta} nueva={nueva} impresion={impresion} onImpresion={setImpresion} onActualizada={poner} />
    </div>
  );
}
