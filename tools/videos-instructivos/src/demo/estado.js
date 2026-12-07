/**
 * Estado inicial de la empresa demo. Todo es ficticio: ningun NIT, nombre ni
 * correo corresponde a una empresa o persona real (dominios .example).
 */
import { CREADO, calcularLinea, codigoDemo, qrDian, sumarDias, totales, uuid } from "./util.js";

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

const tercero = (n, datos) => ({
  id: uuid(n),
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
});

const producto = (n, datos) => ({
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
});

export function aceptarFactura(factura, consecutivo) {
  const numero = `FE${consecutivo}`;
  const cufe = codigoDemo(numero);
  return {
    ...factura,
    consecutivo,
    numero_completo: numero,
    estado: "aceptada",
    cufe,
    qr_code_content: qrDian(cufe),
    fecha_envio: `${factura.fecha}T15:20:00Z`,
    fecha_respuesta: `${factura.fecha}T15:20:04Z`,
  };
}

function facturaAceptada(n, cli, items, fecha) {
  const lineas = items.map(([prod, cantidad], i) => calcularLinea(uuid(3000 + n * 10 + i), prod, cantidad));
  return aceptarFactura(
    {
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
    },
    42 + n,
  );
}

function recibida(n, { numero, proveedor, nit, fecha, total, estado, eventos = [] }) {
  const cufe = codigoDemo(`recibida-${numero}`);
  return {
    id: uuid(700 + n),
    cufe,
    numero,
    proveedor_nombre: proveedor,
    proveedor_nit: nit,
    fecha,
    fecha_vencimiento: sumarDias(fecha, 30),
    forma_pago_label: "Crédito",
    total,
    estado,
    ultimo_evento_rechazado: false,
    observaciones: null,
    creado: `${fecha}T18:00:00Z`,
    eventos,
  };
}

export function estadoInicial() {
  const clientes = [
    tercero(101, { numero_identificacion: "901456789", digito_verificacion: "3", nombre: "Café Monteverde S.A.S.", correo_electronico: "compras@monteverde.example", telefono: "6014440101" }),
    tercero(102, { numero_identificacion: "800987654", digito_verificacion: "1", nombre: "Hotel Mirador del Parque S.A.", correo_electronico: "proveedores@hotelmirador.example" }),
    tercero(103, { tipo_identificacion: "13", tipo_organizacion: "2", numero_identificacion: "1020304050", nombre: "Andrés Felipe Ruiz", correo_electronico: "andres.ruiz@correo.example" }),
  ];
  const productos = [
    producto(1, { codigo: "PAN-001", nombre: "Pan tajado integral x 500 g", precio: 8500 }),
    producto(2, { codigo: "TOR-010", nombre: "Torta de chocolate (8 porciones)", precio: 62000 }),
    producto(3, { codigo: "CAT-100", nombre: "Servicio de catering por persona", tipo: "servicio", precio: 35000 }),
    producto(4, { codigo: "CRO-020", nombre: "Croissant de mantequilla", precio: 4200 }),
    producto(5, { codigo: "INS-500", nombre: "Harina de trigo x 50 kg", precio: 145000, tributo: "01", tarifa_impuesto: 0 }),
    producto(6, { codigo: "SER-900", nombre: "Mantenimiento de horno industrial", tipo: "servicio", precio: 480000 }),
  ];
  const facturas = [
    facturaAceptada(1, clientes[1], [[productos[2], 40]], "2026-12-02"),
    facturaAceptada(2, clientes[0], [[productos[0], 30], [productos[3], 60]], "2026-12-04"),
    facturaAceptada(3, clientes[2], [[productos[1], 1]], "2026-12-05"),
  ];
  const proveedores = [
    tercero(501, { tipo_identificacion: "13", tipo_organizacion: "2", numero_identificacion: "79456123", nombre: "Jorge Enrique Castaño", correo_electronico: "jorge.castano@correo.example", telefono: "3105550188", regimen: "R-99-PN", direccion: "Vereda El Rosal, finca La Esperanza", departamento: "25", municipio: "25754" }),
    tercero(502, { numero_identificacion: "901222333", digito_verificacion: "5", nombre: "Molinos del Sabana S.A.S.", correo_electronico: "ventas@molinossabana.example", direccion: "Km 5 vía Funza", departamento: "25", municipio: "25286" }),
  ];
  const empleados = [
    {
      id: uuid(601),
      tipo_documento: "13",
      numero_documento: "1032456789",
      primer_apellido: "Martínez",
      segundo_apellido: "Rojas",
      primer_nombre: "Diana",
      otros_nombres: "Carolina",
      tipo_trabajador: "01",
      subtipo_trabajador: "00",
      alto_riesgo_pension: false,
      salario_integral: false,
      tipo_contrato: "2",
      sueldo: 1_750_000,
      codigo_trabajador: "EMP-01",
      lugar_trabajo_pais: "CO",
      lugar_trabajo_municipio: "11001",
      lugar_trabajo_direccion: "Calle 45 # 12-30",
      banco: "Banco Demo",
      tipo_cuenta: "Ahorros",
      numero_cuenta: "000123456789",
      correo_electronico: "diana.martinez@correo.example",
      telefono: "3125550142",
      fecha_ingreso: "2025-02-03",
      fecha_retiro: null,
      estado: "activo",
      creado: CREADO,
    },
  ];
  const resolucion = {
    id: uuid(801),
    numero_resolucion: "18764000001234",
    prefijo: "FE",
    rango_minimo: 1,
    rango_maximo: 5000,
    fecha_inicio: "2026-01-15",
    fecha_fin: "2028-01-15",
    technical_key: "fc8eac422eba16e22ffd8c6f94b3f40a6e38162c",
    consecutivo_actual: 46,
    estado_validacion: "validada",
    mensaje_validacion: null,
    fecha_ultima_validacion: "2026-11-02T14:05:00Z",
  };
  const resolucionSoporte = {
    id: uuid(802),
    numero_resolucion: "18764000005678",
    prefijo: "DS",
    rango_minimo: 1,
    rango_maximo: 1000,
    fecha_inicio: "2026-01-15",
    fecha_fin: "2028-01-15",
    consecutivo_actual: 8,
    estado_validacion: "validada",
    mensaje_validacion: null,
    fecha_ultima_validacion: "2026-11-02T14:06:00Z",
    creado: CREADO,
  };
  const recibidas = [
    recibida(1, { numero: "MS-2291", proveedor: "Molinos del Sabana S.A.S.", nit: "901222333", fecha: "2026-11-28", total: 2_436_000, estado: "sin_evento" }),
    recibida(2, { numero: "LV-1187", proveedor: "Lácteos El Valle S.A.", nit: "860555777", fecha: "2026-12-01", total: 1_189_200, estado: "sin_evento" }),
    recibida(3, { numero: "EM-4410", proveedor: "Empaques Modernos Ltda.", nit: "830444999", fecha: "2026-12-02", total: 642_600, estado: "sin_evento" }),
    recibida(4, { numero: "MS-2265", proveedor: "Molinos del Sabana S.A.S.", nit: "901222333", fecha: "2026-11-20", total: 2_610_000, estado: "aceptada" }),
  ];
  return {
    empresa: structuredClone(EMPRESA_DEMO),
    clientes,
    productos,
    facturas,
    notasCredito: [],
    notasDebito: [],
    proveedores,
    empleados,
    nominas: [],
    soportes: [],
    recibidas,
    resolucion,
    resolucionSoporte,
    siguienteId: 1000,
    consecutivos: { nc: 12, nd: 4, nomina: 18, soporte: 8 },
  };
}
