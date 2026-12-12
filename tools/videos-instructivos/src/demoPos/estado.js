/**
 * Estado inicial del minimercado demo de IngeFact POS. Todo es ficticio:
 * ningun NIT, nombre, correo ni codigo de barras corresponde a una empresa,
 * persona o producto real (dominios .example). Las formas siguen
 * apps/api/src/domain/*.py del repo IngeFact-POS.
 */
import { NOMBRE_IMPUESTO, TARIFA_IMPUESTO, calcularLinea, codigoDemo, horaDeHoy, hoy, qrDian, uuid } from "./util.js";

export const EMPRESA_DEMO = {
  id: uuid(1),
  razon_social: "Minimercado El Trébol S.A.S.",
  nombre_comercial: "El Trébol",
  tipo_identificacion: "31",
  numero_identificacion: "901888777",
  digito_verificacion: "3",
  direccion: "Calle 10 # 5-20, Ibagué",
  telefono: "6082770100",
  regimen_fiscal: "48",
  estado: "activo",
  modulos: ["inventario", "compras", "multisede"],
};

export const USUARIO_DEMO = {
  id: uuid(10),
  nombre: "Andrea Rojas",
  email: "andrea@eltrebol.example",
  rol: "propietario",
};

export const MEDIOS_PAGO = {
  efectivo: "Efectivo",
  tarjeta_debito: "Tarjeta débito",
  tarjeta_credito: "Tarjeta crédito",
  transferencia: "Transferencia",
  nequi: "Nequi",
  daviplata: "Daviplata",
  credito: "Crédito",
};

export const ID = {
  sedePrincipal: uuid(20),
  sedeNorte: uuid(21),
  bodega: uuid(22),
  caja1: uuid(30),
  caja2: uuid(31),
  cajaNorte: uuid(32),
};

const usuario = (n, nombre, email, rol, extra = {}) => ({
  id: uuid(n),
  nombre,
  email,
  rol,
  estado: "activo",
  tiene_pin: true,
  caja_ids: [],
  todas_las_sedes: false,
  sede_ids: [],
  permisos_extra: [],
  ...extra,
});

const caja = (id, sedeId, nombre, prefijoRemision) => ({
  id,
  sede_id: sedeId,
  nombre,
  estado: "activa",
  formato_impresion: "80",
  prefijo_remision: prefijoRemision,
  siguiente_remision: 1,
});

const presentacion = (n, nombre, factor, precio, barras) => ({ id: uuid(n), nombre, factor, precio, codigos_barras: barras ? [barras] : [] });

function producto(n, codigo, nombre, categoria, precio, costo, impuesto, barras, extra = {}) {
  return {
    id: uuid(n),
    codigo,
    nombre,
    descripcion: null,
    categoria_id: categoria.id,
    categoria_nombre: categoria.nombre,
    unidad: "94",
    costo,
    precio,
    impuesto,
    codigos_barras: barras ? [barras] : [],
    estado: "activo",
    permite_fracciones: false,
    vender_sin_existencia: null,
    presentaciones: [],
    ...extra,
  };
}

const resolucion = (n, cajaRef, sedeRef, prefijo, numero, siguiente) => ({
  id: uuid(n),
  caja: cajaRef,
  sede: sedeRef,
  numero_resolucion: numero,
  fecha_resolucion: "2026-06-03",
  prefijo,
  rango_desde: 1,
  rango_hasta: 5000,
  vigente_desde: "2026-06-03",
  vigente_hasta: "2028-06-03",
  clave_tecnica: codigoDemo(`clave-${prefijo}`, 64),
  siguiente,
  disponibles: 5000 - siguiente + 1,
  estado: "vigente",
  aviso: null,
});

/**
 * @param {object} o
 * @param {boolean} [o.soloPrincipal] la empresa arranca con la sede Principal (una caja) y la bodega.
 * @param {boolean} [o.sinTurno] la Caja 1 no tiene turno abierto.
 * @param {boolean} [o.primerIngreso] el usuario debe cambiar la clave temporal.
 * @param {boolean} [o.tiendaNueva] recien activada: una sede con una caja, sin resolucion,
 *   productos, equipo ni ventas.
 */
export function estadoInicial({ soloPrincipal = false, sinTurno = false, primerIngreso = false, tiendaNueva = false } = {}) {
  if (tiendaNueva) {
    soloPrincipal = true;
    sinTurno = true;
  }
  const categorias = ["Despensa", "Lácteos", "Bebidas", "Panadería", "Mecato", "Aseo"].map((nombre, i) => ({ id: uuid(40 + i), nombre }));
  const [despensa, lacteos, bebidas, panaderia, mecato, aseo] = categorias;

  const productos = [
    producto(100, "ARR500", "Arroz blanco 500 g", despensa, 2900, 2300, "excluido", "7709990000017"),
    producto(101, "LEC1L", "Leche entera 1 L", lacteos, 4200, 3500, "excluido", "7709990000024"),
    producto(102, "HUE30", "Huevos AA x30", despensa, 18500, 15800, "iva_0", "7709990000031"),
    producto(103, "GAS400", "Gaseosa cola 400 ml", bebidas, 3000, 1900, "iva_19", "7709990000048", {
      presentaciones: [presentacion(200, "Six-pack", 6, 16500, "7709990000055"), presentacion(201, "Paca x24", 24, 62000, "7709990000062")],
    }),
    producto(104, "AGU600", "Agua sin gas 600 ml", bebidas, 1800, 1000, "iva_19", "7709990000079", {
      presentaciones: [presentacion(202, "Paca x24", 24, 38000, "7709990000086")],
    }),
    producto(105, "PAN500", "Pan tajado 500 g", panaderia, 6500, 4900, "excluido", "7709990000093"),
    producto(106, "CAF250", "Café molido 250 g", despensa, 9800, 7600, "iva_5", "7709990000109"),
    producto(107, "ACE1L", "Aceite vegetal 1 L", despensa, 11900, 9400, "iva_5", "7709990000116"),
    producto(108, "QUECAM", "Queso campesino", lacteos, 22000, 17000, "excluido", null, { unidad: "KGM", permite_fracciones: true }),
    producto(109, "CHO30", "Chocolatina 30 g", mecato, 1500, 900, "iva_19", "7709990000123", {
      presentaciones: [presentacion(203, "Caja x12", 12, 16000, "7709990000130")],
    }),
    producto(110, "DET1K", "Detergente en polvo 1 kg", aseo, 12500, 9200, "iva_19", "7709990000147"),
    producto(111, "GALSOD", "Galletas de soda x6", mecato, 4300, 3100, "iva_19", "7709990000154"),
  ];

  const sedes = [
    {
      id: ID.sedePrincipal,
      nombre: "Principal",
      direccion: "Calle 10 # 5-20",
      telefono: "6082770100",
      tipo: "punto_venta",
      estado: "activa",
      cajas: soloPrincipal ? [caja(ID.caja1, ID.sedePrincipal, "Caja 1", "R1")] : [caja(ID.caja1, ID.sedePrincipal, "Caja 1", "R1"), caja(ID.caja2, ID.sedePrincipal, "Caja 2", "R2")],
    },
    ...(soloPrincipal
      ? []
      : [
          {
            id: ID.sedeNorte,
            nombre: "Norte",
            direccion: "Carrera 5 # 80-12",
            telefono: "6082770200",
            tipo: "punto_venta",
            estado: "activa",
            cajas: [caja(ID.cajaNorte, ID.sedeNorte, "Caja 1", "R3")],
          },
        ]),
    { id: ID.bodega, nombre: "Bodega central", direccion: "Carrera 3 # 15-40", telefono: null, tipo: "bodega", estado: "activa", cajas: [] },
  ];

  const ref = (x) => ({ id: x.id, nombre: x.nombre });
  const principal = sedes[0];
  const resoluciones = [
    resolucion(800, ref(principal.cajas[0]), ref(principal), "PA", "18764000012001", 1243),
    ...(soloPrincipal ? [] : [resolucion(801, ref(principal.cajas[1]), ref(principal), "PB", "18764000012002", 418), resolucion(802, { id: ID.cajaNorte, nombre: "Caja 1" }, { id: ID.sedeNorte, nombre: "Norte" }, "NA", "18764000012003", 961)]),
  ];

  const usuarios = [
    usuario(10, USUARIO_DEMO.nombre, USUARIO_DEMO.email, "propietario", { todas_las_sedes: true }),
    usuario(11, "Marta Díaz", "marta@eltrebol.example", "administrador", { sede_ids: [ID.sedePrincipal, ID.sedeNorte] }),
    usuario(12, "Carlos Pérez", "carlos@eltrebol.example", "cajero", { caja_ids: [ID.caja1, ID.caja2] }),
    usuario(13, "Luisa Torres", "luisa@eltrebol.example", "cajero", { caja_ids: soloPrincipal ? [] : [ID.cajaNorte] }),
  ];

  const clientes = [
    cliente(300, "31", "901555222", "6", "Restaurante Sazón Casero S.A.S.", "3105550101", "compras@sazoncasero.example"),
    cliente(301, "13", "1020304050", null, "Jorge Medina", "3115550102", null),
    cliente(302, "13", "52998877", null, "Patricia Gómez", "3125550103", "patricia@correo.example"),
  ];

  const proveedores = [
    proveedor(400, "900555111", "1", "Distribuidora Andina S.A.S.", "Rodrigo Silva", 30),
    proveedor(401, "900777333", "5", "Lácteos del Valle S.A.S.", "Camila Ortiz", 15),
    proveedor(402, "901222444", "0", "Bebidas del Norte S.A.S.", "Andrés Vargas", 30),
  ];

  const s = {
    empresa: EMPRESA_DEMO,
    me: { ...USUARIO_DEMO, debe_cambiar_password: primerIngreso },
    categorias,
    productos,
    sedes,
    resoluciones,
    usuarios,
    clientes,
    proveedores,
    ventas: [],
    devoluciones: [],
    turnos: [],
    compras: [],
    traslados: [],
    existencias: {},
    config: {
      ventas_sin_documento: false,
      tiquete_mensaje: "Gracias por tu compra. Cambios dentro de los 8 días con la factura.",
    },
    siguienteId: 5000,
    siguienteVenta: 1236,
    siguienteDevolucion: 18,
    siguienteCompra: 74,
    siguienteTraslado: 22,
  };

  // Existencias por sede: la bodega guarda mas de lo que venden los locales.
  productos.forEach((p, i) => {
    const base = p.unidad === "KGM" ? 12.5 : 36 + ((i * 17) % 40);
    s.existencias[`${ID.sedePrincipal}:${p.id}`] = base;
    if (!soloPrincipal) s.existencias[`${ID.sedeNorte}:${p.id}`] = Math.round(base * 0.6);
    s.existencias[`${ID.bodega}:${p.id}`] = p.unidad === "KGM" ? 0 : base * 4;
  });

  if (tiendaNueva) {
    Object.assign(s, { productos: [], resoluciones: [], usuarios: usuarios.slice(0, 1), existencias: {} });
    s.sedes = s.sedes.filter((x) => x.tipo === "punto_venta");
  }

  // Turno de hoy en la Caja 1 con las ventas de la manana.
  if (!sinTurno) {
    const turno = {
      id: uuid(700),
      numero: 57,
      caja: ref(principal.cajas[0]),
      sede: ref(principal),
      usuario_id: USUARIO_DEMO.id,
      usuario_nombre: USUARIO_DEMO.nombre,
      fecha: hoy(),
      abierto_en: horaDeHoy("07:02"),
      base: 200000,
      estado: "abierto",
      vencido: false,
      cerrado_en: null,
      cerrado_por_nombre: null,
      nota_cierre: null,
      movimientos: [
        { id: uuid(710), tipo: "salida", valor: 30000, motivo: "Pago del domicilio de pan", usuario_nombre: USUARIO_DEMO.nombre, autorizado_por_nombre: USUARIO_DEMO.nombre, fecha: horaDeHoy("09:40") },
      ],
    };
    s.turnos.push(turno);
    const p = (codigo) => productos.find((x) => x.codigo === codigo);
    const ventasManana = [
      ["07:15", null, [[p("PAN500"), null, 2], [p("LEC1L"), null, 2]], [["efectivo", 25400]]],
      ["07:48", null, [[p("HUE30"), null, 1], [p("ARR500"), null, 4], [p("ACE1L"), null, 1]], [["tarjeta_debito", 42000]]],
      ["08:20", clientes[0], [[p("GAS400"), p("GAS400").presentaciones[1], 2], [p("AGU600"), p("AGU600").presentaciones[0], 1], [p("CAF250"), null, 3]], [["transferencia", 191400]]],
      ["08:55", null, [[p("CHO30"), null, 6], [p("GALSOD"), null, 2]], [["efectivo", 17600]]],
      ["09:32", clientes[1], [[p("DET1K"), null, 1], [p("QUECAM"), null, 0.75], [p("PAN500"), null, 1]], [["nequi", 35500]]],
      ["10:10", null, [[p("GAS400"), p("GAS400").presentaciones[0], 1], [p("CHO30"), null, 4]], [["efectivo", 22500]]],
    ];
    for (const [hora, cli, lineas, pagos] of ventasManana) {
      registrarVentaEnEstado(s, {
        cajaId: ID.caja1,
        clienteId: cli?.id || null,
        lineas: lineas.map(([prod, pres, cantidad]) => ({ producto_id: prod.id, presentacion_id: pres?.id || null, cantidad, descuento: 0 })),
        pagos: pagos.map(([medio, valor]) => ({ medio, valor, referencia: null })),
        fecha: horaDeHoy(hora),
        estadoDian: "aceptada",
      });
    }
  }
  return s;
}

function cliente(n, tipo, numero, dv, nombre, telefono, email) {
  return {
    id: uuid(n),
    tipo_identificacion: tipo,
    numero_identificacion: numero,
    digito_verificacion: dv,
    nombre,
    telefono,
    email,
    direccion: null,
    estado: "activo",
    credito_autorizado: false,
    cupo_credito: 0,
    plazo_credito_dias: 30,
    saldo_credito: 0,
    disponible_credito: 0,
  };
}

function proveedor(n, numero, dv, nombre, contacto, plazo) {
  return {
    id: uuid(n),
    tipo_identificacion: "31",
    numero_identificacion: numero,
    digito_verificacion: dv,
    nombre,
    contacto,
    telefono: "6015550" + String(n).slice(-3),
    email: null,
    plazo_pago_dias: plazo,
    estado: "activo",
    compras: 6 + (n % 5),
  };
}

// --- Ventas ------------------------------------------------------------------------

export const buscarCaja = (s, cajaId) => {
  for (const sede of s.sedes) {
    const c = sede.cajas.find((x) => x.id === cajaId);
    if (c) return { caja: c, sede };
  }
  return null;
};

export const turnoAbiertoDe = (s, cajaId) => s.turnos.find((t) => t.caja.id === cajaId && t.estado === "abierto");

/** Registra una venta con el mismo calculo del backend y la devuelve (VentaResponse). */
export function registrarVentaEnEstado(s, { cajaId, clienteId, lineas, pagos, descuentoGlobal = 0, tipoDocumento = "factura", fecha, estadoDian = "enviando", id }) {
  const { caja, sede } = buscarCaja(s, cajaId);
  const turno = turnoAbiertoDe(s, cajaId);
  const cli = s.clientes.find((c) => c.id === clienteId);
  const resolucion = s.resoluciones.find((r) => r.caja.id === cajaId);
  const numero = s.siguienteVenta++;
  const factura = tipoDocumento === "factura";
  let numeroDocumento = null;
  if (factura && resolucion) numeroDocumento = `${resolucion.prefijo}${resolucion.siguiente++}`;
  if (!factura) numeroDocumento = `${caja.prefijo_remision}-${caja.siguiente_remision++}`;

  const lineasResp = lineas.map((l) => {
    const prod = s.productos.find((p) => p.id === l.producto_id);
    const pres = prod.presentaciones.find((x) => x.id === l.presentacion_id) || null;
    const precio = pres ? pres.precio : prod.precio;
    const tarifa = TARIFA_IMPUESTO[prod.impuesto] ?? 0;
    const v = calcularLinea({ precio, cantidad: Number(l.cantidad), descuento: Number(l.descuento) || 0, tarifa }, descuentoGlobal);
    return {
      id: uuid(s.siguienteId++),
      producto_id: prod.id,
      presentacion_id: pres?.id || null,
      codigo: prod.codigo,
      nombre: prod.nombre,
      presentacion_nombre: pres?.nombre || null,
      unidad: prod.unidad,
      factor: pres ? pres.factor : 1,
      cantidad: Number(l.cantidad),
      precio_unitario: precio,
      tributo: prod.impuesto === "excluido" ? null : prod.impuesto.startsWith("inc") ? "04" : "01",
      tarifa_impuesto: tarifa,
      descuento: Number(l.descuento) || 0,
      bruto: v.bruto,
      valor_descuento: v.descuento,
      subtotal: v.subtotal,
      impuesto: v.impuesto,
      total: v.total,
      cantidad_devuelta: 0,
      _impuesto: prod.impuesto,
    };
  });
  const suma = (k) => Math.round(lineasResp.reduce((t, l) => t + l[k], 0) * 100) / 100;
  const total = suma("total");
  const pagado = pagos.reduce((t, p) => t + Number(p.valor), 0);
  const porImpuesto = {};
  for (const l of lineasResp) {
    if (!l.tarifa_impuesto) continue;
    const k = l._impuesto;
    porImpuesto[k] = porImpuesto[k] || { nombre: NOMBRE_IMPUESTO[k], tarifa: l.tarifa_impuesto, base: 0, valor: 0 };
    porImpuesto[k].base += l.subtotal;
    porImpuesto[k].valor += l.impuesto;
  }
  const cufe = factura ? codigoDemo(`cufe-${numero}`) : null;

  const venta = {
    id: id || uuid(s.siguienteId++),
    numero,
    numero_remision: factura ? null : caja.siguiente_remision - 1,
    numero_documento: numeroDocumento,
    resolucion: factura && resolucion ? (({ numero_resolucion, fecha_resolucion, prefijo, rango_desde, rango_hasta, vigente_desde, vigente_hasta }) => ({ numero_resolucion, fecha_resolucion, prefijo, rango_desde, rango_hasta, vigente_desde, vigente_hasta }))(resolucion) : null,
    tipo_documento: tipoDocumento,
    tipo_documento_nombre: factura ? "Factura electrónica de venta" : "Remisión (sin documento DIAN)",
    estado: "registrada",
    estado_dian: factura ? estadoDian : "no_aplica",
    fecha: fecha || new Date().toISOString(),
    sede: { id: sede.id, nombre: sede.nombre },
    caja: { id: caja.id, nombre: caja.nombre },
    turno_numero: turno?.numero ?? null,
    formato_impresion: caja.formato_impresion,
    usuario_nombre: turno?.usuario_nombre || USUARIO_DEMO.nombre,
    descuento_autorizado_por: null,
    valor_credito: 0,
    saldo_credito: 0,
    fecha_vencimiento: null,
    cufe: factura && estadoDian === "aceptada" ? cufe : null,
    qr_dian: factura && estadoDian === "aceptada" ? qrDian(cufe) : null,
    dian_mensaje: null,
    dian_intentos: factura ? 1 : 0,
    cliente: cli
      ? { id: cli.id, nombre: cli.nombre, tipo_identificacion: cli.tipo_identificacion, identificacion: `${cli.numero_identificacion}${cli.digito_verificacion ? `-${cli.digito_verificacion}` : ""}` }
      : { id: null, nombre: "Consumidor final", tipo_identificacion: null, identificacion: null },
    descuento_global: descuentoGlobal,
    bruto: suma("bruto"),
    descuentos: suma("valor_descuento"),
    subtotal: suma("subtotal"),
    impuestos: suma("impuesto"),
    total,
    pagado,
    cambio: Math.max(pagado - total, 0),
    nota: null,
    lineas: lineasResp,
    pagos: pagos.map((p) => ({ medio: p.medio, medio_nombre: MEDIOS_PAGO[p.medio] || p.medio, valor: Number(p.valor), referencia: p.referencia || null })),
    resumen_impuestos: Object.values(porImpuesto).map((x) => ({ ...x, base: Math.round(x.base * 100) / 100, valor: Math.round(x.valor * 100) / 100 })),
    devoluciones: [],
    total_devuelto: 0,
    _cufe: cufe,
    _turnoId: turno?.id || null,
  };
  s.ventas.unshift(venta);
  return venta;
}

/** La factura llega a la DIAN: queda aceptada con CUFE y QR. */
export function aceptarVenta(v) {
  if (v.tipo_documento !== "factura" || v.estado_dian === "aceptada") return;
  v.estado_dian = "aceptada";
  v.cufe = v._cufe;
  v.qr_dian = qrDian(v._cufe);
}

export const ventaPublica = ({ _cufe, _turnoId, ...v }) => ({ ...v, lineas: v.lineas.map(({ _impuesto, ...l }) => l) });
