import { useNavigate } from "react-router-dom";
import { FormSkeleton } from "@ingefact/ui";
import SeccionCliente from "../../invoices/components/SeccionCliente";
import SeccionLineas from "../../invoices/components/SeccionLineas";
import { MAX_LARGO_NOTAS } from "../../invoices/pages/InvoiceFormPage.validation";
import CampoValidaHasta from "../components/CampoValidaHasta";
import PantallaCotizacion from "../components/PantallaCotizacion";
import ResumenCotizacion from "../components/ResumenCotizacion";
import SeccionTexto from "../components/SeccionTexto";
import useCotizacionForm from "../hooks/useCotizacionForm";
import { MAX_LARGO_CONDICIONES } from "./QuoteFormPage.validation";

export default function QuoteFormPage() {
  const navigate = useNavigate();
  const form = useCotizacionForm();
  const { catalogos, datos, errores } = form;

  return (
    <PantallaCotizacion
      ruta={form.editando ? "Editar" : "Nueva"}
      titulo={form.editando ? "Editar cotización" : "Nueva cotización"}
    >
      <div className="max-w-4xl mx-auto space-y-6">
        {form.errorCarga ? (
          <div role="alert" className="p-3 bg-red-50 border border-fiscal-danger text-fiscal-danger text-sm rounded-brand-md">
            {form.errorCarga}
          </div>
        ) : !catalogos ? (
          <FormSkeleton label="Cargando..." />
        ) : (
          <>
            <SeccionCliente
              {...catalogos}
              cliente={form.cliente}
              fecha={datos.fecha}
              error={errores.cliente}
              errorFecha={errores.fecha}
              onSelectCliente={form.elegirCliente}
              onFechaChange={(fecha) => form.cambiar({ fecha })}
              onCrearCliente={() => form.irACrear("/customers/new")}
            >
              <CampoValidaHasta
                value={datos.validaHasta}
                min={datos.fecha}
                error={errores.validaHasta}
                onChange={(validaHasta) => form.cambiar({ validaHasta })}
              />
            </SeccionCliente>

            <SeccionLineas
              conPago={false}
              lineas={datos.lineas}
              productos={catalogos.productos}
              productoPreseleccionadoId={form.productoNuevoId}
              errores={errores}
              onAddLinea={form.lineas.agregar}
              onRemoveLinea={form.lineas.quitar}
              onLineaCantidadChange={(i, cantidad) => form.lineas.editar(i, { cantidad })}
              onLineaPrecioChange={(i, precio_unitario) => form.lineas.editar(i, { precio_unitario })}
              onCrearProducto={() => form.irACrear("/products/new")}
            />

            <SeccionTexto
              id="condiciones"
              titulo="Condiciones"
              ayuda="Solo aparecen en la cotización: forma de pago, tiempo de entrega, garantía, etc."
              placeholder="Ej: 50 % de anticipo y saldo contra entrega. Entrega en 8 días hábiles."
              value={datos.condiciones}
              maximo={MAX_LARGO_CONDICIONES}
              error={errores.condiciones}
              onChange={(condiciones) => form.cambiar({ condiciones })}
            />
            <SeccionTexto
              id="notas"
              titulo="Notas"
              ayuda="Aparecen en la cotización y pasan a la factura cuando la conviertas."
              placeholder="Ej: Orden de compra 4512."
              value={datos.notas}
              maximo={MAX_LARGO_NOTAS}
              error={errores.notas}
              onChange={(notas) => form.cambiar({ notas })}
            />

            <ResumenCotizacion
              lineas={datos.lineas}
              error={form.errorGuardar}
              guardando={form.guardando}
              onCancelar={() => navigate("/quotes")}
              onGuardar={() => form.guardar({ emitir: false })}
              onEmitir={() => form.guardar({ emitir: true })}
            />
          </>
        )}
      </div>
    </PantallaCotizacion>
  );
}
