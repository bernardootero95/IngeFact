import {
  ChartIcon,
  ClockIcon,
  InvoiceIcon,
  KeyIcon,
  PencilIcon,
  PlusCircleIcon,
  ReceiptIcon,
  RefundIcon,
  ShieldCheckIcon,
  StoreIcon,
  UsersIcon,
} from "@/components/ui/icons";
import type { GuideGroup } from "@/data/guides";

/**
 * Instructivos de IngeFact POS. Los pasos siguen las pantallas y los textos
 * de la app del POS (IngeFact-POS, apps/pos/src, rama main, 2026-12-12): si
 * cambia un menú o un botón allá, actualizar aquí y volver a grabar su video
 * con tools/videos-instructivos (guiones src/guiones/pos-*.js).
 *
 * Los slugs llevan el prefijo "pos-" para no chocar con los de IngeFact.
 */
export const POS_GUIDE_GROUPS: GuideGroup[] = [
  {
    title: "Primeros pasos",
    guides: [
      {
        slug: "pos-primer-ingreso",
        icon: KeyIcon,
        title: "Entra a IngeFact POS por primera vez",
        description: "Tu tienda la activa nuestro equipo; entras con la contraseña temporal que te enviamos.",
        video: { duracion: "1:03" },
        intro:
          "Cuando tu tienda queda activa en IngeFact POS, nuestro equipo crea tu usuario de propietario y te envía las credenciales del primer ingreso.",
        steps: [
          "Recibe el correo con tu usuario y una contraseña temporal.",
          "Entra a la aplicación del POS con tu correo y esa contraseña.",
          "En el primer ingreso el sistema te pide cambiar la contraseña temporal por una tuya antes de continuar.",
          "Llegas al panel de Inicio, donde \"Para empezar\" te muestra qué falta para facturar. Desde el menú lateral entras a Caja, Ventas, Productos, Sedes y cajas, Usuarios y lo demás que incluye tu plan.",
          "Si olvidas la contraseña, usa \"¿Olvidaste tu contraseña?\" en la pantalla de ingreso y te llega un enlace para crear una nueva.",
        ],
        note: "Tu tienda ya trae una sede y una caja creadas. Antes de facturar, solo te falta la resolución de esa caja (siguiente guía).",
      },
      {
        slug: "pos-sedes-cajas-resolucion",
        icon: StoreIcon,
        title: "Configura tus sedes, cajas y resolución",
        description: "Cada caja factura con su propia resolución de la DIAN y su formato de impresión.",
        video: { duracion: "1:17" },
        intro:
          "Cada punto de venta es una sede y cada sede tiene una o más cajas. Para facturar, cada caja necesita una resolución de numeración de la DIAN.",
        steps: [
          "Ve a Sedes y cajas. Ahí ves tus sedes, sus cajas y cuántas te permite tu plan.",
          "Para abrir otro punto de venta usa \"Nueva sede o bodega\": escribe nombre, dirección y teléfono, y créala con su primera caja.",
          "Dentro de una sede, \"Agregar caja\" crea otra caja.",
          "En cada caja, presiona \"Configurar resolución\" y usa \"Traer de la DIAN\" para buscarla con el NIT de tu empresa, o escríbela a mano: número, prefijo, rango, vigencia y clave técnica.",
          "Si ya facturaste con esa resolución en otro sistema, indica el próximo número; si no, déjalo en automático. Presiona \"Guardar resolución\".",
          "Elige el formato de impresión de la caja: tiquete de 80 o 58 mm, media carta o carta.",
        ],
        note: "Las bodegas (desde el plan Pro) también se crean aquí. Guardan inventario y no tienen cajas: reciben compras y traslados.",
      },
      {
        slug: "pos-usuarios-roles",
        icon: UsersIcon,
        title: "Crea usuarios y asigna roles",
        description: "Propietario, administrador, auxiliar y cajero: cada uno ve solo lo que le toca.",
        video: { duracion: "1:00" },
        intro: "Da a cada persona de tu equipo su propio usuario, con el rol y las sedes o cajas en que trabaja.",
        steps: [
          "Ve a Usuarios → Nuevo usuario.",
          "Escribe nombre, correo y contraseña, y elige el rol: administrador (gestiona las sedes que le asignes), auxiliar (carga productos, compras e inventario) o cajero (vende en sus cajas).",
          "Si quieres, ponle un PIN: sirve para cambiar de cajero en la caja sin cerrar la sesión.",
          "Presiona \"Crear usuario\" y, en la lista, usa \"Asignar\" para darle sus cajas (y sus sedes, si es administrador o auxiliar). Sin cajas asignadas, un cajero no puede vender.",
          "Para quitarle el acceso a alguien, desactívalo: su historial de ventas se conserva.",
        ],
        note: "Cada plan trae un número de usuarios. Si necesitas más, se agregan como usuarios adicionales.",
      },
    ],
  },
  {
    title: "Caja y ventas",
    guides: [
      {
        slug: "pos-abrir-turno",
        icon: ClockIcon,
        title: "Abre el turno de caja",
        description: "Cuenta la base en efectivo con que arranca el cajón antes de la primera venta.",
        video: { duracion: "0:49" },
        intro: "Cada caja vende dentro de un turno. El turno arranca con la base en efectivo y se cierra el mismo día.",
        steps: [
          "Entra a Caja. Si es la primera vez en ese equipo, elige con qué caja va a vender.",
          "Cuenta el efectivo con que arranca el cajón y escríbelo en \"Base en efectivo\".",
          "Presiona \"Abrir turno\": la caja queda lista para vender.",
          "Si durante el día sacas o metes efectivo (por ejemplo, para pagar un domicilio), regístralo en \"Efectivo\" con su motivo y su valor.",
        ],
        note: "Las salidas de efectivo las autoriza con su PIN un usuario autorizado, como el propietario o el administrador.",
      },
      {
        slug: "pos-hacer-venta",
        icon: InvoiceIcon,
        title: "Haz una venta y cobra",
        description: "Escanea, cobra con uno o varios medios de pago e imprime el tiquete.",
        video: { duracion: "1:22" },
        intro:
          "La caja está pensada para usarse con teclado y lector de código de barras. Cada venta sale como factura electrónica, también a consumidor final.",
        steps: [
          "Escanea el código del producto o búscalo por nombre (F2). Cada lectura lo agrega a la venta.",
          "Ajusta cantidades o quita productos de la lista si hace falta. Con F7 aplicas un descuento a toda la venta.",
          "Por defecto la venta va a consumidor final. Con F4 identificas al cliente, o lo creas ahí mismo si es nuevo.",
          "Presiona F8 para cobrar. Elige el medio de pago (efectivo, tarjeta, transferencia, Nequi o Daviplata) y el valor recibido. Si el cliente paga con dos medios, agrega otro pago.",
          "La pantalla te muestra el cambio. Presiona \"Registrar venta\" (Enter).",
          "La factura se envía a la DIAN en segundo plano. Imprime el tiquete con P y empieza la siguiente venta con Enter.",
        ],
        note: "Si la DIAN rechaza una factura, la venta queda registrada y la revisas en Ventas, desde donde puedes reenviarla.",
      },
      {
        slug: "pos-cerrar-turno",
        icon: ShieldCheckIcon,
        title: "Cierra el turno y cuadra la caja",
        description: "Cuenta lo que hay en cada medio de pago y revisa la diferencia antes de cerrar.",
        video: { duracion: "0:50" },
        intro: "Al final del día cierras el turno contando lo que recibiste. El sistema lo compara con lo que registraron las ventas.",
        steps: [
          "En Caja, presiona \"Cerrar turno\".",
          "Escribe lo contado en cada medio de pago: el efectivo del cajón, los vouchers de tarjeta y las transferencias.",
          "Revisa la columna de diferencia contra lo esperado. Si todo coincide, verás \"La caja cuadra\".",
          "Confirma el cierre. El turno queda guardado con su detalle en Turnos, donde puedes consultarlo después.",
        ],
        note: "Un administrador puede cerrar el turno de otro cajero si quedó abierto.",
      },
      {
        slug: "pos-devolucion",
        icon: RefundIcon,
        title: "Recibe una devolución",
        description: "Devuelve todo o parte de una venta; si fue facturada, sale la nota crédito ante la DIAN.",
        video: { duracion: "0:52" },
        intro: "Cuando un cliente devuelve productos, la devolución parte siempre de la venta original.",
        steps: [
          "Ve a Ventas y abre la venta.",
          "Presiona \"Devolver\".",
          "Escribe cuánto se devuelve de cada producto: puede ser la venta completa o solo una parte.",
          "Escribe el motivo (por ejemplo, producto vencido), elige en qué medio se le devuelve el dinero al cliente y quién autoriza con su PIN.",
          "Presiona \"Emitir nota crédito\": el sistema la genera y la envía a la DIAN. Si la venta era una remisión, se anula sin pasar por la DIAN.",
          "Imprime el comprobante de la devolución para el cliente.",
        ],
        note: "Quién puede autorizar las devoluciones (propietario, administrador) se define en Usuarios → Roles y permisos.",
      },
    ],
  },
  {
    title: "Productos e inventario",
    guides: [
      {
        slug: "pos-crear-producto",
        icon: PlusCircleIcon,
        title: "Crea un producto",
        description: "Precio con impuestos incluidos, código de barras y presentaciones como caja o six-pack.",
        video: { duracion: "1:11" },
        intro: "Cada producto se vende con un precio que ya incluye su impuesto, así el valor de la caja coincide con el de la góndola.",
        steps: [
          "Ve a Productos → Nuevo producto.",
          "Escribe el código interno, el nombre y el precio de venta con impuestos incluidos, y elige el impuesto: IVA 19 %, 5 % o 0 %, INC 8 % o excluido.",
          "Elige la unidad y marca \"Se vende en fracciones\" si lo vendes por peso o medida.",
          "Elige la categoría y escanea el código de barras del empaque: así se vende con el lector.",
          "Si lo vendes también por caja o paquete, agrega una presentación (por ejemplo \"Caja x24\") con cuántas unidades trae, su precio y su propio código.",
          "Presiona \"Crear producto\".",
        ],
      },
      {
        slug: "pos-importar-productos",
        icon: PencilIcon,
        title: "Importa tu catálogo desde Excel",
        description: "Carga o actualiza muchos productos de una vez con la plantilla.",
        video: { duracion: "0:43" },
        intro: "Si ya tienes tu lista de productos en una hoja de cálculo, cárgala de una vez en lugar de crearlos uno por uno.",
        steps: [
          "Ve a Productos → Importar Excel.",
          "Descarga la plantilla de Excel y llénala con tus productos, uno por fila.",
          "Sube el archivo.",
          "Revisa el resultado: si alguna fila tiene un error, el sistema te dice qué corregir. Nada cambia hasta que confirmes.",
          "Presiona \"Importar\". Los productos nuevos se crean y los que ya existían se actualizan.",
        ],
      },
      {
        slug: "pos-registrar-compra",
        icon: ReceiptIcon,
        title: "Registra una compra a un proveedor",
        description: "La mercancía que compras entra al inventario con su costo. Desde el plan Pro.",
        video: { duracion: "1:07" },
        intro: "Registrar las compras mantiene tu inventario al día y te da el costo real para calcular la utilidad.",
        steps: [
          "Si es un proveedor nuevo, créalo primero en Proveedores.",
          "Ve a Compras → Nueva compra y elige el proveedor.",
          "Escribe el número y la fecha de su factura o remisión.",
          "Agrega los productos con su cantidad y su costo unitario sin IVA, en la presentación en que te llegan (unidad, six-pack, caja).",
          "Si la mercancía ya llegó, presiona \"Registrar compra\" y entra al inventario. Si todavía no llega, elige \"Es un pedido\" y regístralo con su fecha aproximada de llegada.",
        ],
        note: "Las compras y el inventario vienen en los planes Pro y Empresarial.",
      },
      {
        slug: "pos-traslado",
        icon: StoreIcon,
        title: "Traslada mercancía entre sedes",
        description: "Pasa productos de una sede o bodega a otra. Desde el plan Pro.",
        video: { duracion: "1:01" },
        intro: "Un traslado saca mercancía de una sede y la pone en otra en el mismo momento, sin descuadrar el inventario.",
        steps: [
          "Ve a Traslados → Nuevo traslado.",
          "Elige de qué sede o bodega sale y a cuál entra. Necesitas al menos dos sedes o bodegas activas.",
          "Agrega los productos y las cantidades que vas a pasar.",
          "Presiona \"Registrar traslado\": sale de una sede y entra a la otra en el mismo momento.",
          "Consulta en Inventario las existencias de cada sede, y en el kardex de un producto todos sus movimientos.",
        ],
        note: "Los traslados vienen en los planes Pro y Empresarial.",
      },
    ],
  },
  {
    title: "Reportes y configuración",
    guides: [
      {
        slug: "pos-reportes",
        icon: ChartIcon,
        title: "Consulta tus reportes de ventas",
        description: "Ventas por día, sede, caja, cajero y medio de pago, y la utilidad desde el plan Pro.",
        video: { duracion: "0:54" },
        intro: "Los reportes te muestran cómo van las ventas sin hojas de cálculo. Cada usuario ve las sedes que le corresponden.",
        steps: [
          "Ve a Reportes y elige el periodo. Si tienes varias sedes o cajas, filtra por la que quieras.",
          "Revisa el resumen: ventas brutas, devoluciones, ventas netas, impuestos, descuentos y ticket promedio.",
          "Consulta las ventas por día, por cajero y por medio de pago, y el estado ante la DIAN de tus facturas y notas crédito.",
          "Desde el plan Pro, revisa la utilidad por producto y por categoría, y la comparación con el periodo anterior.",
          "Descarga el Excel con todas las hojas del reporte.",
        ],
      },
      {
        slug: "pos-configurar-ventas",
        icon: KeyIcon,
        title: "Configura el tiquete y las remisiones",
        description: "El mensaje al pie del tiquete y si permites ventas sin documento DIAN.",
        video: { duracion: "0:49" },
        intro: "En Configuración defines lo que se imprime y qué documentos puede hacer la caja.",
        steps: [
          "Ve a Configuración.",
          "Escribe el mensaje al pie que quieres en el documento impreso, por ejemplo tu política de cambios.",
          "Si lo necesitas, activa \"Permitir remisiones\": son ventas sin documento DIAN que no consumen documentos de tu plan. Lee el aviso legal y acéptalo para activarlas.",
          "Guarda. El formato de impresión (tiquete de 80 o 58 mm, media carta o carta) se elige en cada caja, en Sedes y cajas.",
        ],
        note: "Las remisiones vienen desactivadas y solo el propietario puede activarlas. Cada remisión queda registrada con quién la hizo.",
      },
    ],
  },
];
