/**
 * Datos de la empresa demo que se ven en los videos y rutas del API simulado
 * que los sirven. Todo es ficticio: ningun NIT, nombre ni correo corresponde
 * a una empresa o persona real. El estado vive en memoria por grabacion, asi
 * una factura creada en el video aparece despues en el listado y el detalle.
 *
 * Las formas de cada respuesta siguen los modelos del backend
 * (apps/api/src/domain/*.py); las tablas DIAN salen de la BD local
 * (fixtures/referencias.json).
 */
import fs from "node:fs";

const REFERENCIAS = JSON.parse(fs.readFileSync(new URL("./fixtures/referencias.json", import.meta.url), "utf8"));

const CREADO = "2026-11-02T14:00:00Z";
const hoy = () => new Date().toISOString().slice(0, 10);
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const EMPRESA_DEMO = {
  id: uuid(1),
  razon_social: "Panadería La Espiga S.A.S.",
  nombre_comercial: "La Espiga",
  numero_identificacion: "900123456",
  digito_verificacion: "8",
  direccion: "Calle 45 # 12-30",
  departamento: "11",
  municipio: "11001",
  regimen: "R-99-PN",
  regimen_fiscal: "48",
  tipo_organizacion: "1",
  telefono: "6015550123",
  correo_electronico: "facturacion@laespiga.example",
  notificacion_correo: true,
  tiene_logo: false,
  mostrar_logo: false,
  id_alegra: "demo-alegra",
  estado: "activa",
  creado: CREADO,
  suscripcion: {
    max_documentos: 300,
    documentos_usados: 42,
    fecha_inicio: "2026-11-01",
    fecha_fin: "2027-10-31",
    estado: "activa",
    estado_plan: "vigente",
    dias_para_vencer: 328,
  },
  usuario_nombre: "Laura Gómez",
};

export const USUARIO_DEMO = {
  id: uuid(10),
  nombre: "Laura Gómez",
  email: "demo@ingefact.com",
  rol: "tenant",
  empresa_id: EMPRESA_DEMO.id,
  terminos_pendientes: false,
  version_terminos: null,
};

const TOKENS = { access_token: "demo-access", refresh_token: "demo-refresh", token_type: "bearer", debe_cambiar_password: false };

function cliente(n, datos) {
  return {
    id: uuid(100 + n),
    tipo_identificacion: "31",
    digito_verificacion: null,
    telefono: null,
    tipo_organizacion: "1",
    regimen_fiscal: "48",
    regimen: "R-99-PN",
    tributo: "01",
    estado: "activo",
    creado: CREADO,
    ...datos,
  };
}

function producto(n, datos) {
  return {
    id: uuid(200 + n),
    tipo: "producto",
    descripcion: null,
    unidad_medida: "94",
    tributo: "01",
    tarifa_impuesto: 19,
    valor_impuesto_excluido: 0,
    estado: "activo",
    creado: CREADO,
    ...datos,
  };
}

function estadoInicial() {
  const clientes = [
    cliente(1, { numero_identificacion: "901456789", digito_verificacion: "3", nombre: "Café Monteverde S.A.S.", correo_electronico: "compras@monteverde.example", telefono: "6014440101" }),
    cliente(2, { numero_identificacion: "800987654", digito_verificacion: "1", nombre: "Hotel Mirador del Parque S.A.", correo_electronico: "proveedores@hotelmirador.example" }),
    cliente(3, { tipo_identificacion: "13", tipo_organizacion: "2", numero_identificacion: "1020304050", nombre: "Andrés Felipe Ruiz", correo_electronico: "andres.ruiz@correo.example" }),
  ];
  const productos = [
    producto(1, { codigo: "PAN-001", nombre: "Pan tajado integral x 500 g", precio: 8500 }),
    producto(2, { codigo: "TOR-010", nombre: "Torta de chocolate (8 porciones)", precio: 62000 }),
    producto(3, { codigo: "CAT-100", nombre: "Servicio de catering por persona", tipo: "servicio", unidad_medida: "94", precio: 35000 }),
    producto(4, { codigo: "CRO-020", nombre: "Croissant de mantequilla", precio: 4200 }),
  ];
  const facturas = [
    facturaAceptada(1, clientes[1], [[productos[2], 40]], "2026-12-02"),
    facturaAceptada(2, clientes[0], [[productos[0], 30], [productos[3], 60]], "2026-12-04"),
    facturaAceptada(3, clientes[2], [[productos[1], 1]], "2026-12-05"),
  ];
  return { clientes, productos, facturas, siguienteConsecutivo: 46, siguienteId: 400 };
}

function calcularLinea(id, prod, cantidad, precio = prod.precio) {
  const subtotal = cantidad * precio;
  const impuesto = Math.round((subtotal * prod.tarifa_impuesto) / 100);
  return {
    id,
    producto_id: prod.id,
    codigo: prod.codigo,
    descripcion: prod.nombre,
    unidad_medida: prod.unidad_medida,
    cantidad,
    precio_unitario: precio,
    tributo: prod.tributo,
    tarifa_impuesto: prod.tarifa_impuesto,
    subtotal_linea: subtotal,
    valor_impuesto_excluido: 0,
    base_gravable_iva: subtotal,
    impuesto_linea: impuesto,
    total_linea: subtotal + impuesto,
  };
}

function totales(lineas) {
  const subtotal = lineas.reduce((s, l) => s + l.subtotal_linea, 0);
  const impuestos = lineas.reduce((s, l) => s + l.impuesto_linea, 0);
  return { subtotal, total_impuestos: impuestos, total: subtotal + impuestos };
}

function cufeDemo(numero) {
  let h = 0;
  const base = `demo-${numero}`;
  let hex = "";
  for (let i = 0; i < 96; i++) {
    h = (h * 31 + base.charCodeAt(i % base.length) + i) >>> 0;
    hex += (h % 16).toString(16);
  }
  return hex;
}

function aceptar(factura, consecutivo) {
  const numero = `FE${consecutivo}`;
  const cufe = cufeDemo(numero);
  return {
    ...factura,
    consecutivo,
    numero_completo: numero,
    estado: "aceptada",
    cufe,
    qr_code_content: `https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${cufe}`,
    fecha_envio: `${factura.fecha}T15:20:00Z`,
    fecha_respuesta: `${factura.fecha}T15:20:04Z`,
  };
}

function facturaAceptada(n, cli, items, fecha) {
  const lineas = items.map(([prod, cantidad], i) => calcularLinea(uuid(300 + n * 10 + i), prod, cantidad));
  const base = {
    id: uuid(300 + n),
    cliente_id: cli.id,
    cliente_nombre: cli.nombre,
    fecha,
    forma_pago: "1",
    metodo_pago: "47",
    fecha_vencimiento: null,
    notas: null,
    razon_rechazo: null,
    notificaciones_dian: null,
    creado: `${fecha}T15:00:00Z`,
    lineas,
    ...totales(lineas),
  };
  return aceptar(base, 42 + n);
}

const itemListado = (f) => ({
  id: f.id,
  cliente_nombre: f.cliente_nombre,
  fecha: f.fecha,
  numero_completo: f.numero_completo,
  estado: f.estado,
  total: f.total,
  cufe: f.cufe,
});

/** Rutas del API simulado (ver mockApi.js). */
export function rutasDemo() {
  const s = estadoInicial();
  const buscarFactura = (id) => s.facturas.find((f) => f.id === id);
  const noEncontrada = { status: 404, body: { detail: "Factura no encontrada." } };

  function armarFactura(body, existente) {
    const cli = s.clientes.find((c) => c.id === body.cliente_id) || s.clientes[0];
    const lineas = (body.lineas || []).map((l, i) => {
      const prod = s.productos.find((p) => p.id === l.producto_id) || s.productos[0];
      return calcularLinea(uuid(s.siguienteId * 10 + i), prod, Number(l.cantidad) || 1, l.precio_unitario ?? prod.precio);
    });
    return {
      id: existente?.id || uuid(s.siguienteId++),
      cliente_id: cli.id,
      cliente_nombre: cli.nombre,
      fecha: body.fecha || hoy(),
      consecutivo: null,
      numero_completo: null,
      estado: "borrador",
      forma_pago: null,
      metodo_pago: null,
      fecha_vencimiento: null,
      notas: body.notas ?? null,
      cufe: null,
      qr_code_content: null,
      razon_rechazo: null,
      notificaciones_dian: null,
      fecha_envio: null,
      fecha_respuesta: null,
      creado: existente?.creado || new Date().toISOString(),
      lineas,
      ...totales(lineas),
    };
  }

  return [
    // Autenticacion
    { method: "POST", path: /^\/api\/v1\/auth\/login$/, handler: () => TOKENS },
    { method: "POST", path: /^\/api\/v1\/auth\/refresh$/, handler: () => TOKENS },
    { method: "POST", path: /^\/api\/v1\/auth\/logout$/, handler: () => ({ status: 204, body: undefined }) },
    { method: "GET", path: /^\/api\/v1\/auth\/me$/, handler: () => USUARIO_DEMO },

    // Tablas DIAN
    {
      method: "GET",
      path: /^\/api\/v1\/public\/reference-tables\/(?<tabla>[\w-]+)$/,
      handler: ({ params }) => REFERENCIAS[params.tabla] || [],
    },

    // Empresa y panel
    { method: "GET", path: /^\/api\/v1\/tenant\/empresa$/, handler: () => EMPRESA_DEMO },
    {
      method: "GET",
      path: /^\/api\/v1\/tenant\/dashboard$/,
      handler: () => {
        const aceptadas = s.facturas.filter((f) => f.estado === "aceptada");
        return {
          facturas_emitidas_mes: aceptadas.length,
          clientes_registrados: s.clientes.length,
          resolucion_configurada: true,
          facturacion_mes: { cantidad: aceptadas.length, total: aceptadas.reduce((t, f) => t + f.total, 0) },
          facturacion_mes_anterior: { cantidad: 3, total: 1_980_000 },
          productos_registrados: s.productos.length,
          tiene_facturas: aceptadas.length > 0,
          pasos_omitidos: [],
        };
      },
    },
    {
      method: "GET",
      path: /^\/api\/v1\/tenant\/dashboard\/actividad$/,
      handler: () => ({
        ultimos_documentos: [...s.facturas]
          .sort((a, b) => b.creado.localeCompare(a.creado))
          .slice(0, 5)
          .map((f) => ({ tipo: "factura", id: f.id, numero: f.numero_completo, fecha: f.fecha, tercero: f.cliente_nombre, total: f.total, estado: f.estado })),
        alertas: { rechazados: {}, en_validacion: {}, borradores: {}, recibidas_sin_evento: 0, resoluciones: [] },
      }),
    },

    // Clientes y productos
    { method: "GET", path: /^\/api\/v1\/tenant\/clientes$/, handler: () => s.clientes },
    {
      method: "GET",
      path: /^\/api\/v1\/tenant\/clientes\/(?<id>[\w-]+)$/,
      handler: ({ params }) => s.clientes.find((c) => c.id === params.id) || { status: 404, body: { detail: "Cliente no encontrado." } },
    },

    // Notas (todavia sin datos demo propios)
    { method: "GET", path: /^\/api\/v1\/tenant\/notas-credito$/, handler: () => [] },
    { method: "GET", path: /^\/api\/v1\/tenant\/notas-debito$/, handler: () => [] },
    { method: "GET", path: /^\/api\/v1\/tenant\/productos$/, handler: () => s.productos },

    // Facturas
    { method: "GET", path: /^\/api\/v1\/tenant\/facturas$/, handler: () => [...s.facturas].reverse().map(itemListado) },
    {
      method: "GET",
      path: /^\/api\/v1\/tenant\/facturas\/(?<id>[\w-]+)$/,
      handler: ({ params }) => buscarFactura(params.id) || noEncontrada,
    },
    {
      method: "POST",
      path: /^\/api\/v1\/tenant\/facturas$/,
      handler: ({ body }) => {
        const factura = armarFactura(body || {});
        s.facturas.push(factura);
        return { status: 201, body: factura };
      },
    },
    {
      method: "PUT",
      path: /^\/api\/v1\/tenant\/facturas\/(?<id>[\w-]+)$/,
      handler: ({ params, body }) => {
        const i = s.facturas.findIndex((f) => f.id === params.id);
        if (i < 0) return noEncontrada;
        s.facturas[i] = armarFactura(body || {}, s.facturas[i]);
        return s.facturas[i];
      },
    },
    {
      method: "POST",
      path: /^\/api\/v1\/tenant\/facturas\/(?<id>[\w-]+)\/enviar$/,
      handler: ({ params, body }) => {
        const i = s.facturas.findIndex((f) => f.id === params.id);
        if (i < 0) return noEncontrada;
        const pago = {
          forma_pago: body?.forma_pago ?? "1",
          metodo_pago: body?.metodo_pago ?? "10",
          fecha_vencimiento: body?.fecha_vencimiento ?? null,
        };
        s.facturas[i] = aceptar({ ...s.facturas[i], ...pago }, s.siguienteConsecutivo++);
        return s.facturas[i];
      },
    },
  ];
}
