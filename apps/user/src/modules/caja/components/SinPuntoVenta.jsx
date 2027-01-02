import { Link } from "react-router-dom";
import { Button } from "@ingefact/ui";
import { TARJETA } from "../estilos";

/** A quien llega a la caja (p. ej. por pos.ingefact.com) con una empresa sin el paquete. */
export default function SinPuntoVenta({ empresa }) {
  return (
    <main className="min-h-dvh flex items-center justify-center bg-neutralCustom-50 font-sans p-4">
      <section className={`${TARJETA} w-full max-w-md p-6 sm:p-8 text-center`}>
        <h1 className="text-xl font-semibold text-neutralCustom-800">Tu empresa no tiene Punto de venta</h1>
        <p className="mt-3 text-sm text-neutralCustom-600">
          La caja solo está disponible con un paquete de Punto de venta, y{" "}
          <strong className="font-medium text-neutralCustom-800">{empresa.nombre_comercial || empresa.razon_social}</strong>{" "}
          no tiene uno. Tus facturas y demás documentos siguen en la oficina.
        </p>
        <Button as={Link} to="/dashboard" variant="primary" size="lg" fullWidth className="mt-6">
          Ir a la oficina
        </Button>
      </section>
    </main>
  );
}
