import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getTurno } from "@ingefact/core-api";
import { Button, FormSkeleton } from "@ingefact/ui";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import { pesos } from "../../inventory/inventario";
import Impresion from "../components/Impresion";
import { useImpresion } from "../preferencias";
import TirillaTurno from "../tirilla/TirillaTurno";
import { textoDiferencia } from "../ventas";

export default function TurnoDetallePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { empresa } = useCurrentEmpresa();
  const [impresion, setImpresion] = useImpresion();
  const [turno, setTurno] = useState(null);
  const [error, setError] = useState(null);

  const cargar = useCallback(() => {
    setError(null);
    getTurno(id).then(setTurno).catch((err) => setError(err.message));
  }, [id]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  if (error) return <ErrorDeCarga onReintentar={cargar}>No se pudo cargar el turno: {error}</ErrorDeCarga>;
  if (!turno) return <div className="p-6"><FormSkeleton label="Cargando turno..." /></div>;
  return (
    <div className="p-4 md:p-6 print:p-0 flex flex-col-reverse lg:flex-row items-center lg:items-start justify-center gap-6">
      <div className="p-4 bg-white border border-neutralCustom-100 shadow-sm print:p-0 print:border-0 print:shadow-none max-w-full overflow-x-auto print:overflow-visible">
        <TirillaTurno turno={turno} empresa={empresa} ancho={impresion.ancho} />
      </div>
      <aside className="print:hidden w-full lg:w-80 bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-4 md:p-6 space-y-4">
        <h2 className="text-lg font-semibold text-neutralCustom-800">{turno.cerrado ? "Turno cerrado" : "Turno en curso"}</h2>
        {turno.cerrado && <p className="text-sm text-neutralCustom-600">{textoDiferencia(turno.diferencia, pesos)}</p>}
        <Impresion impresion={impresion} onCambiar={setImpresion} />
        <Button fullWidth variant="ghost" onClick={() => navigate("/caja/turno")}>Volver a Turno</Button>
      </aside>
    </div>
  );
}
