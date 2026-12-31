import { useState } from "react";
import { SpinnerLoading } from "@ingefact/ui";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import PlanAvisoModal from "./PlanAvisoModal";
import PlanVencidoPage from "../pages/PlanVencidoPage";
import { avisoPendiente, avisosDePlan, marcarAvisoVisto, todoVencido } from "../planEstado";

/**
 * Decide que ve el cliente segun sus paquetes, en cualquier ruta protegida:
 * - todos vencidos: solo la pantalla de plan vencido (estado + descargas).
 * - alguno vencido, sin cupo o por terminar: la app normal, con un aviso al
 *   ingresar que lo lleva a comprar o renovar.
 * El aviso sale una vez por ingreso. La API refuerza lo mismo: con todo
 * vencido rechaza las escrituras, y cada paquete sin cupo o vencido no deja
 * enviar sus documentos a la DIAN.
 */
export default function PlanGate({ children }) {
  const { empresa, loading } = useCurrentEmpresa();
  const [avisoAbierto, setAvisoAbierto] = useState(true);

  if (loading && !empresa) return <SpinnerLoading text="Cargando tu cuenta..." />;
  if (todoVencido(empresa)) return <PlanVencidoPage empresa={empresa} />;

  const avisos = avisosDePlan(empresa);
  const [principal] = avisos;
  const clave = avisos.map((a) => a.id).join("+");
  const mostrar = principal && avisoAbierto && avisoPendiente(empresa.id, clave);

  return (
    <>
      {children}
      {mostrar && (
        <PlanAvisoModal
          abierto
          titulo={avisos.length > 1 ? "Revisa tus paquetes" : principal.titulo}
          tono={principal.tono}
          enlaceCompra={principal.enlace}
          textoAccion={principal.accion}
          onCerrar={() => {
            marcarAvisoVisto(empresa.id, clave);
            setAvisoAbierto(false);
          }}
        >
          {avisos.map((aviso) => (
            <div key={aviso.id} className="space-y-2">
              {avisos.length > 1 && <p className="font-semibold text-neutralCustom-800">{aviso.titulo}</p>}
              {aviso.textos.map((texto) => (
                <p key={texto}>{texto}</p>
              ))}
            </div>
          ))}
        </PlanAvisoModal>
      )}
    </>
  );
}
