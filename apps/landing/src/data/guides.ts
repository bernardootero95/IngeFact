import type { ComponentType } from "react";
import {
  ChartIcon,
  CheckIcon,
  ClockIcon,
  InboxCheckIcon,
  InvoiceIcon,
  KeyIcon,
  PayrollIcon,
  PencilIcon,
  PlusCircleIcon,
  ReceiptIcon,
  RefundIcon,
  SearchIcon,
  ShieldCheckIcon,
  UsersIcon,
  XCircleIcon,
} from "@/components/ui/icons";
import { POS_GUIDE_GROUPS } from "@/data/posGuides";

export interface Guide {
  slug: string;
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
  intro: string;
  steps: string[];
  note?: string;
  /** Video del instructivo, grabado con tools/videos-instructivos: el archivo
   * vive en public/videos/instructivos/<slug>.mp4 (+ .jpg de poster). */
  video?: { duracion: string };
}

export interface GuideGroup {
  title: string;
  guides: Guide[];
}

export type GuideProduct = "IngeFact" | "IngeFact POS";

export const GUIDE_GROUPS: GuideGroup[] = [
  {
    title: "Primeros pasos",
    guides: [
      {
        slug: "iniciar-sesion",
        icon: KeyIcon,
        title: "Inicia sesión por primera vez",
        description: "Tu cuenta la activa nuestro equipo; usa la contraseña temporal que te enviamos para entrar.",
        video: { duracion: "0:38" },
        intro:
          "Cuando tu empresa queda registrada en IngeFact, tú no creas la cuenta: nuestro equipo la activa por ti y te envía las credenciales para tu primer ingreso.",
        steps: [
          "Recibe el correo con tu usuario y una contraseña temporal apenas tu empresa queda activa en IngeFact.",
          "Entra a la aplicación con esas credenciales.",
          "En tu primer ingreso, el sistema te pedirá cambiar la contraseña temporal por una tuya antes de dejarte continuar.",
          "De ahí en adelante, inicia sesión normalmente con tu correo y tu nueva contraseña.",
        ],
        note: "Solo existe un usuario por empresa en IngeFact — no hay un flujo para invitar a más personas de tu equipo.",
      },
      {
        slug: "datos-fiscales",
        icon: PencilIcon,
        title: "Configura tus datos fiscales",
        description: "NIT, régimen y demás datos que la DIAN exige antes de tu primera factura.",
        video: { duracion: "0:43" },
        intro: "Antes de emitir tu primera factura, revisa que los datos de tu empresa estén completos.",
        steps: [
          "Ve a Configuración → Datos de la Empresa.",
          "Tu NIT, razón social y correo aparecen de solo lectura — los administra nuestro equipo porque están ligados a lo ya registrado ante la DIAN.",
          "Puedes editar tú mismo el nombre comercial, el teléfono y la dirección.",
          "Guarda los cambios: se reflejan de inmediato en el menú lateral y en tus documentos.",
        ],
      },
      {
        slug: "panel-principal",
        icon: ChartIcon,
        title: "Conoce tu panel principal",
        description: "Revisa cuántos documentos tienes disponibles y el estado de tu empresa de un vistazo.",
        video: { duracion: "0:44" },
        intro: "El panel principal (Dashboard) es lo primero que ves al iniciar sesión.",
        steps: [
          "Revisa cuántos documentos has emitido y cuántos clientes tienes registrados.",
          "Consulta tus documentos disponibles: cuántos has usado de tu paquete y cuántos te quedan.",
          "El indicador de conexión con la DIAN te confirma que tu empresa está lista para facturar.",
          "Desde el menú lateral accedes a Documentos, Terceros, Catálogo y Configuración.",
        ],
      },
    ],
  },
  {
    title: "Facturación",
    guides: [
      {
        slug: "emitir-factura",
        icon: InvoiceIcon,
        title: "Emitir tu primera factura",
        description: "De la selección del cliente al envío ante la DIAN, paso a paso.",

        video: { duracion: "1:22" },
        intro:
          "Antes de tu primera factura necesitas tener al menos un cliente registrado, un producto o servicio en tu catálogo, y tu Resolución DIAN configurada.",
        steps: [
          "Ve a Documentos → Facturas → Nueva factura.",
          "Elige el cliente, o créalo ahí mismo sin perder lo que ya llevas escrito.",
          "Agrega las líneas de producto o servicio: el precio y el impuesto se calculan solos, pero puedes ajustar el precio unitario si lo necesitas.",
          "Revisa el resumen de totales, siempre visible en la misma pantalla.",
          "Usa \"Guardar borrador\" para seguir después sin gastar numeración, o \"Enviar a DIAN\" para emitirla de verdad.",
          "Si la DIAN la rechaza, puedes corregirla y reenviarla sin perder tu trabajo ni tu cupo.",
          "Ya aceptada, puedes ver su representación gráfica con QR y firma digital, descargar el XML, o reenviarla por correo a tu cliente.",
        ],
      },
      {
        slug: "nota-credito",
        icon: RefundIcon,
        title: "Crear una nota crédito",
        description: "Cuándo usarla y cómo queda vinculada a la factura original.",
        video: { duracion: "0:42" },
        intro: "Una nota crédito ajusta o corrige una factura que ya fue aceptada por la DIAN.",
        steps: [
          "Desde el detalle de una factura aceptada, usa el botón \"Nota crédito\".",
          "Elige si es total o parcial: puedes seleccionar solo algunas líneas y ajustar la cantidad a devolver.",
          "Selecciona el motivo, tomado del catálogo oficial de la DIAN.",
          "Guarda como borrador o envíala directo.",
          "Puedes crear varias notas parciales sobre la misma factura mientras quede saldo por acreditar.",
        ],
      },
      {
        slug: "nota-debito",
        icon: PlusCircleIcon,
        title: "Crear una nota débito",
        description: "Para cargos adicionales sobre una factura ya emitida.",
        video: { duracion: "0:34" },
        intro: "A diferencia de la nota crédito, la nota débito agrega un cargo — no descuenta nada de lo ya facturado.",
        steps: [
          "Al igual que la nota crédito, se crea desde el detalle de una factura ya aceptada.",
          "Agrega las líneas del cargo adicional que quieres cobrar.",
          "Selecciona el motivo del catálogo oficial de la DIAN.",
          "Guarda como borrador o envíala a la DIAN.",
        ],
      },
      {
        slug: "anular-documento",
        icon: XCircleIcon,
        title: "Anular una factura",
        description: "Qué opciones tienes si emitiste una factura por error.",
        video: { duracion: "0:35" },
        intro: "Anular una factura genera automáticamente una nota crédito por el 100% de su valor.",
        steps: [
          "En el detalle de una factura aceptada, usa el botón \"Anular\".",
          "IngeFact arma la nota crédito completa con el motivo oficial de anulación — no necesitas llenar ningún formulario.",
          "Cuando esa nota queda aceptada, la factura pasa a estado \"Anulada\".",
          "Si solo necesitas corregir una parte de la factura, usa una nota crédito parcial en su lugar (ver guía \"Crear una nota crédito\").",
        ],
      },
    ],
  },
  {
    title: "Nómina, documento soporte y facturas recibidas",
    guides: [
      {
        slug: "nomina-electronica",
        icon: PayrollIcon,
        title: "Emitir un comprobante de nómina",
        description: "Registra al empleado y transmite su nómina electrónica a la DIAN.",
        video: { duracion: "1:16" },
        intro:
          "La nómina electrónica no usa resolución de numeración: IngeFact lleva el consecutivo por ti. Primero registra al empleado en Terceros → Empleados.",
        steps: [
          "Ve a Terceros → Empleados → Nuevo empleado y completa tipo de trabajador, contrato, salario y lugar de trabajo.",
          "Ve a Documentos → Nómina → Nuevo comprobante y elige el empleado: sus datos se copian al comprobante.",
          "Indica el periodo, las fechas de liquidación y de pago, y la forma y el método de pago.",
          "Completa los devengados (básico, transporte, horas extra, vacaciones, prima, cesantías, incapacidades…) y las deducciones (salud, pensión, retención…).",
          "Usa \"Guardar borrador\" para seguir después o \"Enviar a DIAN\" para transmitirlo.",
          "Ya aceptado, descarga el PDF o el XML, o envíalo por correo al empleado. Si hace falta, usa \"Anular\".",
        ],
        note: "Cada comprobante de nómina aceptado descuenta un documento de tu paquete, y anularlo descuenta otro.",
      },
      {
        slug: "documento-soporte",
        icon: ReceiptIcon,
        title: "Emitir un documento soporte",
        description: "Para compras a proveedores que no están obligados a facturar.",
        video: { duracion: "1:12" },
        intro:
          "El documento soporte tiene su propia resolución de numeración, distinta de la de facturación. Configúrala antes de emitir el primero.",
        steps: [
          "Ve a Configuración → Resoluciones DIAN y registra la resolución de documento soporte que te autorizó la DIAN.",
          "Registra al proveedor en Terceros → Proveedores con su NIT, tipo de organización y dirección.",
          "Ve a Documentos → Documento Soporte → Nuevo documento, elige el proveedor y agrega los productos o servicios comprados.",
          "Usa \"Guardar borrador\" o envíalo a la DIAN.",
          "Ya aceptado, descarga el PDF o el XML, o envíalo por correo al proveedor.",
        ],
        note: "Cada documento soporte aceptado descuenta un documento de tu paquete.",
      },
      {
        slug: "aceptar-facturas-recibidas",
        icon: InboxCheckIcon,
        title: "Aceptar o reclamar una factura recibida",
        description: "Registra los eventos RADIAN sobre las facturas que te emiten tus proveedores.",
        video: { duracion: "1:18" },
        intro:
          "Cuando un proveedor te emite una factura electrónica, puedes informar a la DIAN que la recibiste, que recibiste lo facturado y si la aceptas o la reclamas.",
        steps: [
          "Ve a Documentos → Facturas Recibidas → Agregar y escribe el CUFE de la factura: traemos de la DIAN el proveedor, el número y el valor. Si son muchas, usa \"Carga masiva\" con el reporte de documentos de la DIAN.",
          "Abre la factura y, en \"Registrar evento\", elige el evento que corresponda.",
          "El orden es: acuse de recibo, recibo de la mercancía o servicio y, al final, aceptación o reclamo (rechazo). IngeFact solo te ofrece el siguiente evento posible.",
          "Para el acuse y el recibo de la mercancía escribe los datos de quien lo registra; si es un reclamo, indica el motivo.",
          "Presiona \"Enviar a la DIAN\": la DIAN valida que tu empresa sea la receptora real de la factura.",
        ],
        note: "Cada factura recibida descuenta un solo documento de tu paquete, con su primer evento aceptado por la DIAN; los siguientes eventos de esa factura no descuentan. Con el plan vencido no se puede registrar ningún evento.",
      },
      {
        slug: "eventos-en-bloque",
        icon: CheckIcon,
        title: "Aplicar un evento a varias facturas",
        description: "Acusa, confirma, acepta o reclama muchas facturas recibidas de una sola vez.",
        video: { duracion: "1:09" },
        intro:
          "Si recibes muchas facturas, puedes aplicarles el mismo evento a todas las de un periodo, o solo a las de un proveedor, en un único envío.",
        steps: [
          "Ve a Documentos → Facturas Recibidas → Eventos en bloque.",
          "Elige el rango de fechas de emisión de las facturas y, si quieres limitarlo a un proveedor, escribe su NIT. Vacío incluye a todos.",
          "Elige el evento a aplicar: acuse de recibo, recibo de mercancía, aceptar factura o rechazar factura (en este caso, con el motivo del reclamo).",
          "Escribe los datos de quien realiza el evento: tipo y número de documento, nombres, apellidos y cargo.",
          "Presiona \"Validar\": verás cuántas facturas cumplen los criterios y cuántos documentos de tu paquete se usarán. Solo se cuentan las facturas a las que ese evento todavía se les puede aplicar según los eventos que ya tienen, y solo descuentan las que aún no tienen un evento aceptado.",
          "Presiona \"Emitir\", revisa el resumen, marca la casilla de confirmación y presiona \"Sí, enviar\". No cierres la página mientras avanza el envío.",
          "Al terminar verás cuántos eventos se aplicaron y, para los que fallaron, el motivo de cada uno.",
        ],
        note: "Cada factura descuenta un solo documento, con su primer evento aceptado; si ya tenía uno, el nuevo evento no descuenta. Si no te alcanzan para todas las facturas, IngeFact te dice cuántos necesitas y cuántos tienes, y no envía ninguno. Puedes aplicar hasta 200 facturas por envío.",
      },
    ],
  },
  {
    title: "Resolución DIAN",
    guides: [
      {
        slug: "configurar-resolucion",
        icon: ShieldCheckIcon,
        title: "Configurar tu resolución",
        description: "Cómo registrar el rango autorizado por la DIAN en IngeFact.",
        video: { duracion: "0:47" },
        intro: "Sin una resolución configurada no podrás enviar facturas a la DIAN.",
        steps: [
          "Ve a Configuración → Resoluciones DIAN.",
          "Ingresa los datos exactos que te autorizó la DIAN: número de resolución, prefijo, rango mínimo y máximo, fechas de vigencia y clave técnica.",
          "Si tu resolución ya está registrada ante la DIAN, puedes usar \"Importar\" para prellenar el formulario.",
          "Guarda los cambios.",
        ],
      },
      {
        slug: "entender-consecutivo",
        icon: ChartIcon,
        title: "Entender tu consecutivo",
        description: "Cómo se incrementa el número autorizado en cada factura.",
        video: { duracion: "0:38" },
        intro: "El consecutivo es el número interno que IngeFact asigna a cada factura dentro de tu rango autorizado.",
        steps: [
          "Arranca en el número mínimo de tu rango y sube de a uno cada vez que envías una factura a la DIAN (nunca al guardar un borrador).",
          "Si vienes de otro proveedor y ya tienes documentos emitidos fuera de IngeFact, puedes ajustar el \"Consecutivo Actual\" manualmente para continuar donde ibas.",
          "Una vez que el consecutivo avanza, no se puede retroceder.",
          "Si llega al número máximo de tu rango, no podrás seguir facturando hasta configurar una resolución nueva.",
        ],
      },
      {
        slug: "renovar-resolucion",
        icon: ClockIcon,
        title: "Renovar una resolución vencida",
        description: "Qué hacer cuando tu rango autorizado está por agotarse.",
        video: { duracion: "0:52" },
        intro: "Cuando tu resolución esté por vencer o tu rango se agote, la renovación se tramita ante la DIAN, no dentro de IngeFact.",
        steps: [
          "Tramita la renovación de tu resolución directamente ante la DIAN.",
          "Con la nueva resolución en mano, vuelve a Configuración → Resoluciones DIAN.",
          "Actualiza número, prefijo, rango y fechas con los datos nuevos.",
          "Guarda los cambios: tus facturas anteriores no se ven afectadas, y las nuevas usan la resolución actualizada.",
        ],
      },
    ],
  },
  {
    title: "Clientes",
    guides: [
      {
        slug: "registrar-cliente",
        icon: UsersIcon,
        title: "Registrar un cliente",
        description: "Datos mínimos para poder facturarle a un nuevo cliente.",
        video: { duracion: "0:51" },
        intro: "Registra a tus clientes una vez y reutilízalos en cualquier factura o nota.",
        steps: [
          "Ve a Terceros → Clientes → Nuevo cliente.",
          "Completa tipo y número de identificación, nombre, régimen fiscal y responsabilidad tributaria.",
          "Puedes usar \"Consultar DIAN\" para autocompletar nombre y correo a partir del NIT (ver la siguiente guía).",
          "Guarda: el cliente queda disponible para elegirlo en cualquier factura o nota.",
        ],
      },
      {
        slug: "consultar-nit",
        icon: SearchIcon,
        title: "Consultar un NIT ante la DIAN",
        description: "Cómo autocompletar los datos de un adquiriente automáticamente.",
        video: { duracion: "0:39" },
        intro: "Ahorra tiempo al registrar un cliente autocompletando sus datos desde su NIT.",
        steps: [
          "En el formulario de un cliente nuevo (o al editar uno existente), ingresa el número de identificación.",
          "Presiona \"Consultar DIAN\".",
          "Si el NIT está registrado como adquiriente, IngeFact autocompleta el nombre y el correo.",
          "Si no está registrado, el sistema te avisa y completas los datos a mano.",
          "Revisa y ajusta los datos autocompletados antes de guardar.",
        ],
      },
    ],
  },
];

const GROUPS_BY_PRODUCT: [GuideProduct, GuideGroup[]][] = [
  ["IngeFact", GUIDE_GROUPS],
  ["IngeFact POS", POS_GUIDE_GROUPS],
];

/** Las guías de los dos productos: para el sitemap y las rutas estáticas. */
export const ALL_GUIDES: Guide[] = GROUPS_BY_PRODUCT.flatMap(([, groups]) => groups.flatMap((group) => group.guides));

export function findGuideBySlug(
  slug: string
): { guide: Guide; groupTitle: string; product: GuideProduct } | undefined {
  for (const [product, groups] of GROUPS_BY_PRODUCT) {
    for (const group of groups) {
      const guide = group.guides.find((g) => g.slug === slug);
      if (guide) return { guide, groupTitle: group.title, product };
    }
  }
  return undefined;
}
