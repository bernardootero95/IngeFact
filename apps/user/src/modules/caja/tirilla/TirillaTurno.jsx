import { fechaHora, pesos } from "../../inventory/inventario";
import { textoDiferencia } from "../ventas";
import { EncabezadoEmpresa, Fila, Papel, Separador } from "./Papel";

/** Las cuentas del turno, para guardar con el dinero. */
export default function TirillaTurno({ turno, empresa, ancho }) {
  return (
    <Papel ancho={ancho}>
      <EncabezadoEmpresa empresa={empresa} />
      <Separador />
      <p className="text-center font-bold">{turno.cerrado ? "CIERRE DE CAJA" : "CAJA EN CURSO"}</p>
      <Separador />
      <p>{turno.caja}</p>
      <p>Abrió: {fechaHora(turno.abierto)}{turno.abierto_por && ` · ${turno.abierto_por}`}</p>
      {turno.cerrado && <p>Cerró: {fechaHora(turno.cerrado)}{turno.cerrado_por && ` · ${turno.cerrado_por}`}</p>}
      <Separador />
      <Fila izquierda={`Facturas (${turno.facturas.cantidad})`} derecha={pesos(turno.facturas.total)} />
      <Fila izquierda={`Remisiones (${turno.remisiones.cantidad})`} derecha={pesos(turno.remisiones.total)} />
      <Fila izquierda="TOTAL VENDIDO" derecha={pesos(turno.total_ventas)} fuerte />
      {turno.a_credito > 0 && <Fila izquierda="Quedó a crédito" derecha={pesos(turno.a_credito)} />}
      <Separador />
      {turno.medios.map((m) => <Fila key={m.medio} izquierda={m.nombre} derecha={pesos(m.valor)} />)}
      <Separador />
      <Fila izquierda="Base" derecha={pesos(turno.base)} />
      {turno.movimientos.map((m) => (
        <Fila key={m.id} izquierda={`${m.tipo === "entrada" ? "Entrada" : "Salida"}: ${m.motivo}`} derecha={`${m.tipo === "entrada" ? "" : "-"}${pesos(m.valor)}`} />
      ))}
      <Fila izquierda="Efectivo que debe haber" derecha={pesos(turno.efectivo_esperado)} fuerte />
      {turno.cerrado && (
        <>
          <Fila izquierda="Efectivo contado" derecha={pesos(turno.contado)} />
          <p className="font-bold">{textoDiferencia(turno.diferencia, pesos)}</p>
          {turno.nota_cierre && <p className="break-words">Nota: {turno.nota_cierre}</p>}
          <p className="mt-10 border-t border-black pt-0.5 text-center">Firma</p>
        </>
      )}
    </Papel>
  );
}
