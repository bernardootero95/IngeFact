import { useCallback, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { listTurnos } from "@ingefact/core-api";
import { ClickableRow, ToastAlert } from "@ingefact/ui";
import { fechaHora, pesos } from "../../inventory/inventario";
import { useCaja } from "../CajaContext";
import AbrirTurno from "../components/AbrirTurno";
import CierreForm from "../components/CierreForm";
import ListaPaginada from "../components/ListaPaginada";
import MovimientoForm from "../components/MovimientoForm";
import ResumenTurno from "../components/ResumenTurno";
import Seccion from "../components/Seccion";
import { TARJETA } from "../estilos";
import { textoDiferencia } from "../ventas";

const COLUMNAS = [{ titulo: "Abrió" }, { titulo: "Cerró" }, { titulo: "Quién" }, { titulo: "Cuadre" }];

function Turno({ turno }) {
  const ruta = `/caja/turnos/${turno.id}`;
  return (
    <ClickableRow to={ruta} className="hover:bg-neutralCustom-50 transition-colors">
      <td className="px-4 py-3 whitespace-nowrap"><ClickableRow.Link to={ruta} className="font-medium text-neutralCustom-800">{fechaHora(turno.abierto)}</ClickableRow.Link></td>
      <td className="px-4 py-3 whitespace-nowrap">{turno.cerrado ? fechaHora(turno.cerrado) : "Abierto"}</td>
      <td className="px-4 py-3">{turno.abierto_por ?? "—"}</td>
      <td className="px-4 py-3">{turno.cerrado ? textoDiferencia(turno.diferencia, pesos) : "—"}</td>
    </ClickableRow>
  );
}

export default function TurnoPage() {
  const navigate = useNavigate();
  const { estado, recargar } = useCaja();
  const [mensaje, setMensaje] = useState(null);
  const pedir = useCallback((pagina) => listTurnos(pagina), []);
  const { turno } = estado;

  return (
    <>
      {turno ? (
        <Seccion titulo="Turno abierto" subtitulo={`Desde ${fechaHora(turno.abierto)}${turno.abierto_por ? `, por ${turno.abierto_por}` : ""}`}
          acciones={<Link to={`/caja/turnos/${turno.id}`} className="text-sm text-brand-600 hover:underline underline-offset-2">Imprimir cómo va</Link>}>
          <ResumenTurno turno={turno} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <section aria-labelledby="mover" className={`${TARJETA} p-4 md:p-5`}>
              <h3 id="mover" className="text-sm font-semibold text-neutralCustom-800 mb-3">Registrar entrada o salida</h3>
              <MovimientoForm turno={turno} onRegistrado={(_, texto) => { setMensaje(texto); recargar(); }} />
            </section>
            <section aria-labelledby="cerrar" className={`${TARJETA} p-4 md:p-5`}>
              <h3 id="cerrar" className="text-sm font-semibold text-neutralCustom-800 mb-3">Cerrar el turno</h3>
              <CierreForm turno={turno} onCerrado={(cerrado) => navigate(`/caja/turnos/${cerrado.id}`)} />
            </section>
          </div>
        </Seccion>
      ) : (
        <AbrirTurno />
      )}
      <Seccion titulo="Turnos anteriores">
        <ListaPaginada key={turno?.id ?? "cerrado"} pedir={pedir} columnas={COLUMNAS} vacio="Aún no se ha abierto ningún turno.">
          {(t) => <Turno key={t.id} turno={t} />}
        </ListaPaginada>
      </Seccion>
      <ToastAlert message={mensaje} type="success" onClose={() => setMensaje(null)} />
    </>
  );
}
