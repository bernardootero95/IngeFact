import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  duplicarCotizacion,
  eliminarCotizacion,
  emitirCotizacion,
  enviarCotizacionPorCorreo,
  facturarCotizacion,
  obtenerPdfCotizacion,
  responderCotizacion,
} from "@ingefact/core-api";
import { Button, ConfirmPopover } from "@ingefact/ui";
import EnviarCorreoPopover from "../../../components/EnviarCorreoPopover";
import { abrirRepresentacion } from "../../../utils/representacionPdf";
import { accionesDe, mensajeEliminar } from "../cotizaciones";

/** Botones del detalle segun el estado. `onCambio(cotizacion)` recibe la
 * version actualizada y `onAviso(message, type)` muestra el toast. */
export default function AccionesCotizacion({ cotizacion, onCambio, onAviso }) {
  const navigate = useNavigate();
  const [enCurso, setEnCurso] = useState(null);
  const { id, estado } = cotizacion;
  const puede = accionesDe(estado);

  const ejecutar = async (nombre, accion) => {
    setEnCurso(nombre);
    try {
      await accion();
    } catch (error) {
      onAviso(error.message, "error");
    } finally {
      setEnCurso(null);
    }
  };
  const propsDe = (nombre) => ({ loading: enCurso === nombre, disabled: Boolean(enCurso) });

  const emitir = () =>
    ejecutar("emitir", async () => {
      const emitida = await emitirCotizacion(id);
      onCambio(emitida);
      onAviso(`Cotización ${emitida.numero_completo} emitida.`);
    });
  const responder = (respuesta) =>
    ejecutar(respuesta, async () => onCambio(await responderCotizacion(id, respuesta)));
  const facturar = () =>
    ejecutar("facturar", async () => {
      const factura = await facturarCotizacion(id);
      navigate(`/invoices/${factura.id}/edit`);
    });
  const duplicar = () =>
    ejecutar("duplicar", async () => {
      const copia = await duplicarCotizacion(id);
      navigate(`/quotes/${copia.id}/edit`);
    });
  const eliminar = () =>
    ejecutar("eliminar", async () => {
      await eliminarCotizacion(id);
      navigate("/quotes");
    });
  const verPdf = () =>
    ejecutar("pdf", () =>
      abrirRepresentacion({
        tieneDocumentoValido: true,
        obtenerPdf: () => obtenerPdfCotizacion(id),
        onError: (message) => onAviso(message, "error"),
      }),
    );

  return (
    <div className="flex flex-wrap gap-3">
      {puede.emitir && (
        <ConfirmPopover
          message="Al emitirla recibe su número, cuenta en el límite de tu plan y ya no se puede editar."
          confirmLabel="Emitir"
          confirmVariant="primary"
          onConfirm={emitir}
        >
          {({ ask }) => (
            <Button variant="primary" onClick={ask} {...propsDe("emitir")}>
              Emitir
            </Button>
          )}
        </ConfirmPopover>
      )}
      {puede.editar && <Button onClick={() => navigate(`/quotes/${id}/edit`)}>Editar</Button>}

      {cotizacion.factura && (
        <Button variant="primary" onClick={() => navigate(`/invoices/${cotizacion.factura.id}`)}>
          Ver factura
        </Button>
      )}
      {puede.facturar &&
        (estado === "vencida" ? (
          <ConfirmPopover
            message="Esta cotización ya venció. ¿Crear la factura con los mismos precios?"
            confirmLabel="Crear factura"
            confirmVariant="primary"
            onConfirm={facturar}
          >
            {({ ask }) => (
              <Button variant="primary" onClick={ask} {...propsDe("facturar")}>
                Crear factura
              </Button>
            )}
          </ConfirmPopover>
        ) : (
          <Button variant="primary" onClick={facturar} {...propsDe("facturar")}>
            Crear factura
          </Button>
        ))}

      {puede.compartir && (
        <>
          <Button onClick={verPdf} {...propsDe("pdf")}>
            Ver PDF
          </Button>
          <EnviarCorreoPopover
            variant="button"
            label="Enviar correo"
            defaultEmail={cotizacion.cliente_correo || ""}
            onEnviar={(correo) => enviarCotizacionPorCorreo(id, correo)}
            onEnviado={(correo) => onAviso(`Cotización enviada a ${correo}.`)}
          />
        </>
      )}
      {puede.responder && (
        <>
          <Button variant="outline" onClick={() => responder("aceptada")} title="El cliente la aceptó" {...propsDe("aceptada")}>
            Marcar aceptada
          </Button>
          <Button onClick={() => responder("rechazada")} title="El cliente la rechazó" {...propsDe("rechazada")}>
            Marcar rechazada
          </Button>
        </>
      )}
      {puede.deshacerRespuesta && (
        <Button onClick={() => responder("emitida")} title="Volver a dejarla sin respuesta" {...propsDe("emitida")}>
          Quitar respuesta
        </Button>
      )}
      <Button onClick={duplicar} {...propsDe("duplicar")}>
        Duplicar
      </Button>
      {puede.eliminar && (
        <ConfirmPopover message={mensajeEliminar(estado)} confirmLabel="Eliminar" onConfirm={eliminar}>
          {({ ask }) => (
            <Button variant="danger" onClick={ask} {...propsDe("eliminar")}>
              Eliminar
            </Button>
          )}
        </ConfirmPopover>
      )}
    </div>
  );
}
