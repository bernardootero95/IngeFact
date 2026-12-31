import { Button } from "@ingefact/ui";
import { WhatsAppIcon } from "./iconos";

const TONOS = {
  danger: { caja: "border-fiscal-danger/30 bg-fiscal-danger/10", texto: "text-neutralCustom-800" },
  warning: { caja: "border-amber-300 bg-amber-50", texto: "text-amber-900" },
  info: { caja: "border-fiscal-info/30 bg-fiscal-info/10", texto: "text-neutralCustom-800" },
};

/** Aviso fijo del inicio sobre un paquete: vencido, sin cupo o por terminar (ver avisosDePlan). */
export default function AvisoPlanBanner({ aviso }) {
  const { caja, texto } = TONOS[aviso.tono];
  const tituloId = `aviso-${aviso.id}`;
  return (
    <section
      role={aviso.tono === "info" ? undefined : "alert"}
      aria-labelledby={tituloId}
      className={`flex flex-col gap-4 rounded-brand-lg border p-5 sm:flex-row sm:items-center sm:justify-between ${caja} ${texto}`}
    >
      <div className="min-w-0">
        <h3 id={tituloId} className="text-base font-semibold">
          {aviso.titulo}
        </h3>
        {aviso.textos.map((parrafo) => (
          <p key={parrafo} className="mt-1 text-sm leading-relaxed">
            {parrafo}
          </p>
        ))}
      </div>
      <Button
        as="a"
        href={aviso.enlace}
        target="_blank"
        rel="noopener noreferrer"
        variant={aviso.tono === "info" ? "outline" : "primary"}
        icon={WhatsAppIcon}
        className="shrink-0"
      >
        {aviso.accion}
      </Button>
    </section>
  );
}
