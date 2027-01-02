import { Navigate } from "react-router-dom";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import InventarioLayout from "../../inventory/components/InventarioLayout";
import { controlaCredito } from "../control";

/** Las pantallas de Créditos solo existen si la empresa activó el control. */
export default function CreditosLayout(props) {
  const { empresa, loading } = useCurrentEmpresa();
  if (!loading && empresa && !controlaCredito(empresa)) return <Navigate to="/dashboard" replace />;
  return <InventarioLayout {...props} />;
}
