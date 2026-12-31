import CampoTexto from "../../../components/CampoTexto";
import { formatoCop, formatoNumero } from "../../conciliacion/conciliacion";
import { AMPLIACION, BOLSA, CORRECCION, DOCUMENTOS, camposDe, esVenta, planesElegibles, precioSugerido } from "../cambioPlan";
import SelectorTarjetas from "./SelectorTarjetas";

/** Los campos que pide cada acción sobre un paquete (ver CAMPOS en cambioPlan.js). */
export default function CamposPaquete({ producto, accion, valores, errores, onCambio, catalogo, paquete, sugerido }) {
  const visibles = camposDe(producto, accion);
  const campo = (nombre, props) =>
    visibles.includes(nombre) && (
      <CampoTexto
        id={nombre}
        valor={valores[nombre]}
        error={errores[nombre]}
        onChange={(valor) => onCambio(nombre, valor)}
        {...props}
      />
    );
  // Al ampliar Documentos no hay precio de lista: hay que escribirlo.
  const pideValor = sugerido === null && producto === DOCUMENTOS;
  const precioDe = (planId) =>
    precioSugerido({ producto, accion, valores: { planId }, planes: catalogo.planes, paquete });

  return (
    <div className="space-y-6">
      {visibles.includes("planId") && (
        <SelectorTarjetas
          id="planId"
          leyenda="Plan *"
          valor={valores.planId}
          error={errores.planId}
          onCambio={(valor) => onCambio("planId", valor)}
          vacio={
            accion === AMPLIACION
              ? "No hay un plan más grande a la venta. Puedes venderle una bolsa."
              : "No hay planes a la venta. Créalos en «Planes»."
          }
          opciones={planesElegibles(catalogo.planes, accion, paquete).map((p) => ({
            id: p.id,
            titulo: p.nombre,
            detalle: `${formatoNumero(p.documentos_mes)} documentos al mes`,
            precio: accion === AMPLIACION ? `+ ${formatoCop(precioDe(p.id))}` : formatoCop(p.precio_anual),
          }))}
        />
      )}
      {visibles.includes("bolsaId") && (
        <SelectorTarjetas
          id="bolsaId"
          leyenda="Bolsa *"
          valor={valores.bolsaId}
          error={errores.bolsaId}
          onCambio={(valor) => onCambio("bolsaId", valor)}
          vacio="No hay bolsas a la venta. Créalas en «Planes»."
          opciones={catalogo.bolsas
            .filter((b) => b.activo)
            .map((b) => ({
              id: b.id,
              titulo: b.nombre,
              detalle: `${formatoNumero(b.cantidad)} documentos`,
              precio: formatoCop(b.precio),
            }))}
        />
      )}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {campo("maxDocumentos", {
          etiqueta: accion === AMPLIACION ? "Total de documentos *" : "Documentos del paquete *",
          type: "number",
          min: 1,
          placeholder: "Ej: 1200",
          ayuda:
            accion === AMPLIACION
              ? `Hoy tiene ${formatoNumero(paquete.max_documentos)}: escribe el total nuevo.`
              : undefined,
        })}
        {esVenta(accion) &&
          campo("precio", {
            etiqueta: `Valor a cobrar (COP)${pideValor ? " *" : ""}`,
            type: "number",
            min: 0,
            placeholder: sugerido === null ? (pideValor ? "Ej: 90000" : "") : String(sugerido),
            ayuda:
              sugerido === null
                ? pideValor
                  ? "0 = se activa sin factura."
                  : "Sale del precio de lo que elijas arriba."
                : `Vacío cobra ${formatoCop(sugerido)}. 0 = sin factura.`,
          })}
        {campo("fechaInicio", { etiqueta: "Fecha de inicio *", type: "date" })}
        {campo("fechaFin", { etiqueta: "Último día *", type: "date" })}
      </div>
      {accion !== CORRECCION && accion !== BOLSA && !visibles.includes("fechaFin") && (
        <p className="text-xs text-neutralCustom-500">Ampliar conserva las fechas del plan.</p>
      )}
    </div>
  );
}
