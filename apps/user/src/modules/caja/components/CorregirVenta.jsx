import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { reenviarVenta } from "@ingefact/core-api";
import { Button, FormAlert } from "@ingefact/ui";
import { CONSUMIDOR_FINAL } from "../carrito";
import ClienteVenta from "./ClienteVenta";

/** La DIAN rechazó la factura: se arreglan los datos del cliente o se pone a nombre de otro, y se reenvía. */
export default function CorregirVenta({ venta, onReenviada }) {
  const navigate = useNavigate();
  const [cliente, setCliente] = useState({ id: venta.cliente_id, nombre: venta.cliente, identificacion: venta.cliente_identificacion });
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const volverA = `/caja/ventas/${venta.id}`;

  const reenviar = async () => {
    setEnviando(true);
    setError(null);
    try {
      onReenviada(await reenviarVenta(venta.id, cliente.id));
    } catch (err) {
      setError(err.message);
      setEnviando(false);
    }
  };

  return (
    <section aria-label="Corregir factura" className="space-y-4 border-t border-neutralCustom-100 pt-4">
      <FormAlert>{venta.razon_rechazo ?? "La DIAN no aceptó esta factura."}</FormAlert>
      {venta.a_credito > 0 ? (
        <p className="text-sm text-neutralCustom-600">Es a crédito: el cliente no se puede cambiar, pero sí corregir sus datos.</p>
      ) : (
        <ClienteVenta cliente={cliente} conConsumidorFinal={false} volverA={volverA} onCambiar={setCliente} />
      )}
      <div className="flex flex-wrap gap-2">
        {cliente.identificacion !== CONSUMIDOR_FINAL && (
          <Button onClick={() => navigate(`/customers/${cliente.id}/edit`, { state: { returnTo: volverA } })}>Editar cliente</Button>
        )}
        <Button variant="primary" loading={enviando} onClick={reenviar}>Reenviar a la DIAN</Button>
      </div>
      <FormAlert>{error}</FormAlert>
    </section>
  );
}
