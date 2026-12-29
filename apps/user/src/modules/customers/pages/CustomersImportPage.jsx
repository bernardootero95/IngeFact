import { descargarPlantillaClientes, importarClientes, revisarImportacionClientes } from "@ingefact/core-api";
import ImportarTercerosPage from "../../importacionTerceros/pages/ImportarTercerosPage";

const CLIENTES = {
  singular: "cliente",
  plural: "clientes",
  ruta: "/customers",
  descargarPlantilla: descargarPlantillaClientes,
  revisar: revisarImportacionClientes,
  importar: importarClientes,
};

export default function CustomersImportPage() {
  return <ImportarTercerosPage tipo={CLIENTES} />;
}
