import type { PosPlan } from "@/data/posPricing";
import { CheckIcon, WhatsAppIcon } from "@/components/ui/icons";
import { NewTabHint } from "@/components/ui/NewTabHint";
import { buildWhatsAppLink } from "@/lib/whatsapp";

export function PosPlanCard({ nombre, descripcion, precioAnual, equivalenteMensual, limites, incluye, destacado }: PosPlan) {
  const message = `Hola, quiero IngeFact POS en el plan ${nombre} (${precioAnual} al año).`;

  return (
    <div
      className={`relative flex h-full flex-col rounded-brand-lg border bg-white p-7 text-left ${
        destacado ? "border-2 border-brand-600" : "border-neutralCustom-100"
      }`}
    >
      {destacado && (
        <span className="absolute left-1/2 -top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white">
          Recomendado
        </span>
      )}
      <h3 className="text-xl font-extrabold text-neutralCustom-800">{nombre}</h3>
      <p className="mt-1.5 min-h-[44px] text-sm leading-relaxed text-neutralCustom-500">{descripcion}</p>

      <div className="mt-5 text-xs font-semibold uppercase tracking-wide text-neutralCustom-500">Precio anual</div>
      <div className="mt-1 text-[32px] font-extrabold leading-none tabular-nums text-brand-600">{precioAnual}</div>
      <p className="mt-2 text-[13px] tabular-nums text-neutralCustom-500">
        Equivale a <strong className="font-bold text-neutralCustom-800">{equivalenteMensual} al mes</strong>
      </p>

      <a
        href={buildWhatsAppLink(message)}
        target="_blank"
        rel="noopener noreferrer"
        className={`mt-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-brand-md px-4 py-2.5 text-[14px] font-semibold transition-colors ${
          destacado
            ? "bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-700"
            : "border border-neutralCustom-100 text-neutralCustom-800 hover:border-brand-400 hover:text-brand-600 active:bg-brand-50"
        }`}
      >
        <WhatsAppIcon className="h-4 w-4" />
        Lo quiero
        <span className="sr-only"> el plan {nombre} de IngeFact POS por {precioAnual} al año</span>
        <NewTabHint />
      </a>

      <ul className="mt-6 space-y-2 border-t border-neutralCustom-100 pt-5 text-sm text-neutralCustom-800">
        {limites.map((limite) => (
          <li key={limite} className="font-semibold tabular-nums">
            {limite}
          </li>
        ))}
      </ul>
      <ul className="mt-4 space-y-2.5 text-sm text-neutralCustom-500">
        {incluye.map((item) => (
          <li key={item} className="flex gap-2.5">
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
