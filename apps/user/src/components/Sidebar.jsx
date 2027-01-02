import { useNavigate } from "react-router-dom";
import { SidebarShell } from "@ingefact/ui";
import { useCurrentEmpresa } from "../context/useCurrentEmpresa";
import { useAuthStore } from "../modules/auth/store/authStore";
import { PUNTO_VENTA, paqueteDe } from "../modules/plan/planEstado";
import logo from "../assets/logo 2.png";

const navItems = [
  {
    name: "Inicio",
    path: "/dashboard",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M4 6a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2H6a2 2 0 01-2-2v-4zM14 16a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 01-2-2v-4z"
      />
    ),
  },
  {
    name: "Documentos",
    path: "/invoices",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
      />
    ),
    children: [
      { name: "Cotizaciones", path: "/quotes" },
      { name: "Facturas", path: "/invoices" },
      { name: "Notas Crédito", path: "/credit-notes" },
      { name: "Notas Débito", path: "/debit-notes" },
      { name: "Facturas Recibidas", path: "/received-invoices" },
      { name: "Documento Soporte", path: "/support-documents" },
      { name: "Nómina", path: "/payroll" },
    ],
  },
  {
    name: "Terceros",
    path: "/customers",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
      />
    ),
    children: [
      { name: "Clientes", path: "/customers" },
      { name: "Proveedores", path: "/suppliers" },
      { name: "Empleados", path: "/employees" },
    ],
  },
  {
    name: "Catálogo",
    path: "/products",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
      />
    ),
  },
  {
    name: "Configuración",
    path: "/settings",
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
      />
    ),
    children: [
      { name: "Datos de la Empresa", path: "/settings/company" },
      { name: "Habilitación DIAN", path: "/settings/habilitacion" },
      { name: "Resoluciones DIAN", path: "/settings/resolution" },
      { name: "Impuestos", path: "/settings/taxes" },
    ],
  },
];

const CAJA = {
  name: "Caja",
  path: "/caja",
  icon: (
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"
    />
  ),
};

const INVENTARIO = {
  name: "Inventario",
  path: "/inventory",
  icon: (
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"
    />
  ),
};

const COMPRAS = {
  name: "Compras",
  path: "/purchases",
  icon: (
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"
    />
  ),
};

const CREDITOS = {
  name: "Créditos",
  path: "/credits",
  icon: (
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
    />
  ),
};

const CONFIGURACION_PUNTO_VENTA = { name: "Punto de venta", path: "/settings/point-of-sale" };

/** Con el paquete de Punto de venta: la caja arriba, y lo demás después del catálogo. */
function navItemsDe(empresa) {
  if (!paqueteDe(empresa, PUNTO_VENTA)) return navItems;
  return navItems.flatMap((item) => {
    if (item.path === "/dashboard") return [item, CAJA];
    if (item.path === "/products") return [item, INVENTARIO, COMPRAS, ...(empresa.control_credito ? [CREDITOS] : [])];
    if (item.path === "/settings") return [{ ...item, children: [...item.children, CONFIGURACION_PUNTO_VENTA] }];
    return [item];
  });
}

export default function Sidebar() {
  const navigate = useNavigate();
  const { empresa, loading } = useCurrentEmpresa();
  const { profile, logout } = useAuthStore();

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const companyName = loading
    ? "Cargando..."
    : empresa?.nombre_comercial || empresa?.razon_social || "Mi Empresa";

  return (
    <SidebarShell
      logo={logo}
      headerLabel={companyName}
      navItems={navItemsDe(empresa)}
      footerLabel={profile?.email || "Cargando..."}
      roleBadge="Facturador"
      onLogout={handleLogout}
    />
  );
}
