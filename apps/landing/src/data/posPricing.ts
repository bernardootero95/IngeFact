import type { ComponentType } from "react";
import { ChartIcon, InvoiceIcon, ReceiptIcon, RefundIcon, StoreIcon, UsersIcon } from "@/components/ui/icons";
import type { FaqEntry } from "@/data/faq";

/**
 * IngeFact POS: producto aparte de IngeFact, con su propia app y suscripción.
 *
 * Los valores salen del catálogo del POS (IngeFact-POS,
 * apps/api/src/application/catalogo_inicial.py). Se publica SOLO el precio
 * anual (decisión del 2026-12-12); el valor mensual es una referencia
 * calculada (anual / 12), no un precio que se pueda pagar.
 */
export const POS_PATH = "/punto-de-venta-pos";

export interface PosPlan {
  nombre: string;
  descripcion: string;
  precioAnual: string;
  equivalenteMensual: string;
  limites: string[];
  incluye: string[];
  destacado?: boolean;
}

const cop = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const pesos = (valor: number) => `$${cop.format(valor)}`;

const POS_PLAN_VALUES = [
  {
    nombre: "Básico",
    descripcion: "Para vender y facturar rápido en una sola caja, sin manejar inventario.",
    precioAnual: 385_000,
    sedes: 1,
    cajas: 1,
    usuarios: 2,
    documentosMes: 600,
    incluye: ["Pantalla de venta e impresión del tiquete", "Catálogo de productos con importación desde Excel", "Turnos y cierre de caja", "Reportes de ventas"],
  },
  {
    nombre: "Pro",
    descripcion: "Para tiendas que controlan existencias, compras y más de un punto de venta.",
    precioAnual: 880_000,
    sedes: 2,
    bodegas: 1,
    cajas: 3,
    usuarios: 6,
    documentosMes: 2_500,
    destacado: true,
    incluye: ["Todo lo del plan Básico", "Inventario por sede con costo PEPS", "Compras y proveedores", "Traslados entre sedes y bodega", "Reportes de utilidad y exportación a Excel"],
  },
  {
    nombre: "Empresarial",
    descripcion: "Para cadenas con varias sedes, bodegas y alto volumen de ventas.",
    precioAnual: 2_420_000,
    sedes: 5,
    bodegas: 3,
    cajas: 8,
    usuarios: 20,
    documentosMes: 8_000,
    incluye: ["Todo lo del plan Pro", "Hasta 5 sedes y 3 bodegas", "Mayor cupo de documentos al mes"],
  },
] as const;

function plural(cantidad: number, singular: string, varios: string) {
  return `${cop.format(cantidad)} ${cantidad === 1 ? singular : varios}`;
}

export const POS_PLANS: PosPlan[] = POS_PLAN_VALUES.map((p) => ({
  nombre: p.nombre,
  descripcion: p.descripcion,
  precioAnual: pesos(p.precioAnual),
  equivalenteMensual: pesos(Math.round(p.precioAnual / 12)),
  limites: [
    plural(p.sedes, "sede", "sedes"),
    ...("bodegas" in p ? [plural(p.bodegas, "bodega", "bodegas")] : []),
    plural(p.cajas, "caja", "cajas en total"),
    plural(p.usuarios, "usuario", "usuarios"),
    `${cop.format(p.documentosMes)} documentos electrónicos al mes`,
  ],
  incluye: [...p.incluye],
  destacado: "destacado" in p && p.destacado,
}));

/** El plan de entrada, para los textos de "desde $X al mes". */
export const POS_PLAN_DESDE = POS_PLANS[0];

export interface PosFeature {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
}

export const POS_FEATURES: PosFeature[] = [
  {
    icon: StoreIcon,
    title: "Venta rápida en caja",
    description: "Busca o escanea con lector de código de barras, cobra en efectivo, tarjeta, transferencia, Nequi o Daviplata e imprime el tiquete.",
  },
  {
    icon: InvoiceIcon,
    title: "Documento electrónico DIAN",
    description: "Cada venta sale con su documento electrónico validado por la DIAN, con CUFE y código QR.",
  },
  {
    icon: ReceiptIcon,
    title: "Inventario y compras",
    description: "Desde el plan Pro: existencias por sede y bodega, pedidos a proveedores y compras que entran al inventario con su costo.",
  },
  {
    icon: RefundIcon,
    title: "Devoluciones y notas crédito",
    description: "Recibe devoluciones de tus clientes y genera la nota crédito a partir de la venta original.",
  },
  {
    icon: UsersIcon,
    title: "Cajas, turnos y usuarios",
    description: "Abre y cierra turnos por caja, y da a cada persona su rol: propietario, administrador, auxiliar o cajero.",
  },
  {
    icon: ChartIcon,
    title: "Reportes de ventas y utilidad",
    description: "Ventas por día, sede, caja, cajero y medio de pago. Desde el plan Pro, utilidad por producto y exportación a Excel.",
  },
];

export const POS_FAQ: FaqEntry[] = [
  {
    question: "¿Cómo se paga IngeFact POS?",
    answer:
      "Se paga por año, por adelantado y por transferencia. El valor mensual que ves en cada plan es solo una referencia: el precio anual dividido entre 12.",
  },
  {
    question: "¿El cupo de documentos es anual o mensual?",
    answer:
      "Mensual. Cada mes se renueva el cupo de documentos electrónicos de tu plan. Si un mes necesitas más, puedes ampliarlo con documentos adicionales.",
  },
  {
    question: "¿Puedo agregar más usuarios, cajas o sedes?",
    answer:
      "Sí. A cualquier plan se le pueden sumar usuarios, cajas o sedes adicionales. Escríbenos y te cotizamos lo que necesitas.",
  },
  {
    question: "¿Es lo mismo que IngeFact?",
    answer:
      "No. IngeFact POS es un producto aparte, pensado para vender en mostrador: minimercados, ferreterías, droguerías y tiendas. IngeFact sigue siendo el software para facturar, hacer nómina y documento soporte con paquetes prepagados.",
  },
  {
    question: "¿Puedo cambiar de plan?",
    answer: "Sí. Si tu negocio crece puedes pasar a un plan superior y solo pagas la diferencia por el tiempo que queda de tu año.",
  },
];
