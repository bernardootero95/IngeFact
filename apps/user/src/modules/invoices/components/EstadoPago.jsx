import { ESTADO_PAGO } from "../pagoFactura";

export default function EstadoPago({ pago }) {
  const info = ESTADO_PAGO[pago?.estado];
  if (!info) return <span className="text-neutralCustom-500" title="Aún no se ha emitido">-</span>;
  return (
    <span
      title={info.detalle}
      className={`inline-flex items-center whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-medium ${info.classes}`}
    >
      {info.label}
    </span>
  );
}
