import { formatearCantidad } from "@ingefact/utils";
import { PIE_SOFTWARE_DOCUMENTO } from "../../../utils/pieLegalDocumento";
import { fechaHora, pesos } from "../../inventory/inventario";
import { dia } from "../../purchases/compras";
import { EncabezadoEmpresa, Fila, Papel, Separador } from "./Papel";
import QrDian from "./QrDian";

function Titulo({ venta }) {
  if (venta.tipo === "remision") {
    return (
      <>
        <p>REMISIÓN No. {venta.numero}</p>
        <p>Documento no válido como factura</p>
      </>
    );
  }
  return (
    <>
      <p>FACTURA ELECTRÓNICA DE VENTA</p>
      <p>No. {venta.numero}</p>
    </>
  );
}

function Linea({ linea }) {
  return (
    <div className="mb-1">
      <p className="break-words">{linea.descripcion}</p>
      <Fila izquierda={`${formatearCantidad(linea.cantidad)} x ${pesos(linea.precio)}`} derecha={pesos(linea.total + linea.descuento)} />
      {linea.descuento > 0 && <Fila izquierda="  Descuento" derecha={`-${pesos(linea.descuento)}`} />}
    </div>
  );
}

function Validacion({ venta, ancho, onListo }) {
  const r = venta.resolucion;
  return (
    <div className="text-center">
      {r && (
        <p>
          Resolución DIAN No. {r.numero} del {dia(r.fecha_inicio)}. Autoriza del {r.prefijo}{r.desde} al {r.prefijo}{r.hasta}, vigente hasta el {dia(r.fecha_fin)}.
        </p>
      )}
      {venta.cufe && venta.qr ? (
        <>
          <QrDian texto={venta.qr} tamano={ancho === "58" ? 104 : 120} onListo={onListo} />
          <p className="break-all text-[9px] leading-tight">CUFE: {venta.cufe}</p>
        </>
      ) : (
        <p className="mt-1 font-bold">
          {venta.estado_dian === "rechazada" ? "Factura por corregir ante la DIAN." : "Factura en validación ante la DIAN."}
        </p>
      )}
    </div>
  );
}

/** Lo que se lleva el cliente, en rollo de 80 o 58 mm. */
export default function TirillaVenta({ venta, empresa, logo, ancho, onListo }) {
  return (
    <Papel ancho={ancho}>
      <EncabezadoEmpresa empresa={empresa} logo={logo} />
      <Separador />
      <div className="text-center font-bold"><Titulo venta={venta} /></div>
      <Separador />
      <p>Fecha: {fechaHora(venta.creado)}</p>
      <p>{venta.caja}{venta.vendedor && ` · ${venta.vendedor}`}</p>
      <p className="break-words">Cliente: {venta.cliente}</p>
      <p>NIT/CC: {venta.cliente_identificacion}</p>
      <Separador />
      {venta.lineas.map((linea, i) => <Linea key={i} linea={linea} />)}
      <Separador />
      {venta.descuentos > 0 && <Fila izquierda="Descuentos" derecha={`-${pesos(venta.descuentos)}`} />}
      {venta.impuestos > 0 && <Fila izquierda="Subtotal sin IVA" derecha={pesos(venta.subtotal)} />}
      {venta.detalle_impuestos.map((i) => (
        <Fila key={i.tarifa} izquierda={`IVA ${formatearCantidad(i.tarifa)} %`} derecha={pesos(i.valor)} />
      ))}
      <Fila izquierda="TOTAL" derecha={pesos(venta.total)} fuerte />
      <Separador />
      {venta.pagos.map((p) => (
        <Fila key={p.medio} izquierda={p.nombre} derecha={pesos(p.medio === "efectivo" ? p.valor + venta.cambio : p.valor)} />
      ))}
      {venta.cambio > 0 && <Fila izquierda="Cambio" derecha={pesos(venta.cambio)} fuerte />}
      {venta.a_credito > 0 && (
        <>
          <Fila izquierda="Queda debiendo" derecha={pesos(venta.a_credito)} fuerte />
          <p>Vence el {dia(venta.vencimiento)}.</p>
          <p className="mt-10 border-t border-black pt-0.5 text-center">Firma y documento del cliente</p>
        </>
      )}
      {venta.tipo === "factura" && (
        <>
          <Separador />
          <Validacion venta={venta} ancho={ancho} onListo={onListo} />
          <p className="mt-2 text-center text-[8px] leading-tight">{PIE_SOFTWARE_DOCUMENTO}</p>
        </>
      )}
      <p className="mt-2 text-center">¡Gracias por su compra!</p>
    </Papel>
  );
}
