import { descargarPlantillaProveedores, importarProveedores, revisarImportacionProveedores } from "@ingefact/core-api";
import ImportarTercerosPage from "../../importacionTerceros/pages/ImportarTercerosPage";

const PROVEEDORES = {
  singular: "proveedor",
  plural: "proveedores",
  ruta: "/suppliers",
  descargarPlantilla: descargarPlantillaProveedores,
  revisar: revisarImportacionProveedores,
  importar: importarProveedores,
};

export default function SuppliersImportPage() {
  return <ImportarTercerosPage tipo={PROVEEDORES} />;
}
