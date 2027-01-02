import { fechaHora, pesos } from "../../inventory/inventario";
import { TARJETA } from "../estilos";

function Fila({ label, valor, fuerte, detalle }) {
  return (
    <div className={`flex justify-between gap-4 ${fuerte ? "pt-2 border-t border-neutralCustom-100 font-semibold text-neutralCustom-800" : ""}`}>
      <dt>{label}{detalle && <span className="text-neutralCustom-500"> · {detalle}</span>}</dt>
      <dd className="tabular-nums whitespace-nowrap">{valor}</dd>
    </div>
  );
}

function Bloque({ titulo, children }) {
  return (
    <section className={`${TARJETA} p-4 md:p-5`}>
      <h3 className="text-sm font-semibold text-neutralCustom-800 mb-3">{titulo}</h3>
      <dl className="space-y-2 text-sm text-neutralCustom-600">{children}</dl>
    </section>
  );
}

const cuantas = (n) => (n === 1 ? "1 venta" : `${n} ventas`);

export default function ResumenTurno({ turno }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
      <Bloque titulo="Vendido">
        <Fila label="Facturas" detalle={cuantas(turno.facturas.cantidad)} valor={pesos(turno.facturas.total)} />
        <Fila label="Remisiones" detalle={cuantas(turno.remisiones.cantidad)} valor={pesos(turno.remisiones.total)} />
        <Fila label="Total" valor={pesos(turno.total_ventas)} fuerte />
      </Bloque>
      <Bloque titulo="Cómo pagaron">
        {turno.medios.map((m) => <Fila key={m.medio} label={m.nombre} valor={pesos(m.valor)} />)}
        {turno.a_credito > 0 && <Fila label="Quedó a crédito" valor={pesos(turno.a_credito)} />}
        {turno.medios.length === 0 && turno.a_credito === 0 && <p className="text-neutralCustom-500">Aún no hay ventas.</p>}
      </Bloque>
      <Bloque titulo="Efectivo en la caja">
        <Fila label="Base" valor={pesos(turno.base)} />
        <Fila label="Ventas en efectivo" valor={pesos(turno.medios.find((m) => m.medio === "efectivo")?.valor ?? 0)} />
        <Fila label="Entradas" valor={pesos(turno.entradas)} />
        <Fila label="Salidas" valor={turno.salidas > 0 ? `−${pesos(turno.salidas)}` : pesos(0)} />
        <Fila label="Debe haber" valor={pesos(turno.efectivo_esperado)} fuerte />
      </Bloque>
      <Bloque titulo="Entradas y salidas">
        {turno.movimientos.map((m) => (
          <Fila key={m.id} label={m.motivo} detalle={fechaHora(m.creado)} valor={`${m.tipo === "entrada" ? "+" : "−"}${pesos(m.valor)}`} />
        ))}
        {turno.movimientos.length === 0 && <p className="text-neutralCustom-500">No ha entrado ni salido dinero aparte de las ventas.</p>}
      </Bloque>
    </div>
  );
}
