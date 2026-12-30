import { useEffect, useState } from "react";
import { getLimiteCotizaciones } from "@ingefact/core-api";
import { Button } from "@ingefact/ui";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import { WhatsAppIcon } from "../../plan/components/iconos";
import { enlaceCompraPaquete } from "../../plan/planEstado";

const numero = (valor) => valor.toLocaleString("es-CO");

/** Cuantas cotizaciones sin facturar quedan en el plan. Es informativo: si no
 * carga, no se muestra (la API valida el limite al emitir). */
export default function LimiteCotizaciones() {
  const { empresa } = useCurrentEmpresa();
  const [limite, setLimite] = useState(null);

  useEffect(() => {
    let activo = true;
    getLimiteCotizaciones()
      .then((data) => activo && setLimite(data))
      .catch(() => {});
    return () => {
      activo = false;
    };
  }, []);

  if (!limite) return null;

  if (limite.disponibles > 0) {
    return (
      <p className="mb-4 text-sm text-neutralCustom-600">
        Llevas <strong className="font-semibold text-neutralCustom-800">{numero(limite.usadas)}</strong> de{" "}
        {numero(limite.maximo)} cotizaciones sin facturar. Las que terminan en una factura enviada a la DIAN no cuentan.
      </p>
    );
  }

  const sinPlan = limite.maximo === 0;
  return (
    <section
      role="status"
      className="mb-4 flex flex-col gap-4 rounded-brand-lg border border-amber-300 bg-amber-50 p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <h3 className="text-base font-semibold text-amber-900">
          {sinPlan ? "Necesitas un plan activo para emitir cotizaciones" : "Llegaste al límite de cotizaciones"}
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-amber-900">
          {sinPlan
            ? "Puedes preparar borradores y emitirlos cuando tengas un paquete."
            : `Tu plan admite ${numero(limite.maximo)} cotizaciones sin facturar. Factura las que ya aceptaron tus clientes o amplía tu paquete para emitir más.`}
        </p>
      </div>
      <Button
        as="a"
        href={enlaceCompraPaquete(empresa)}
        target="_blank"
        rel="noopener noreferrer"
        variant="primary"
        icon={WhatsAppIcon}
        className="shrink-0"
      >
        Comprar paquete
      </Button>
    </section>
  );
}
