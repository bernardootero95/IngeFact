/**
 * Rutas del API simulado de IngeFact POS (ver ../mockApi.js). Cada grabacion
 * parte de un estado nuevo (estado.js), asi lo que el video crea aparece
 * despues en los listados. Las formas siguen apps/api/src/domain/*.py del
 * repo IngeFact-POS.
 */
import {
  EMPRESA_DEMO,
  ID,
  MEDIOS_PAGO,
  aceptarVenta,
  buscarCaja,
  estadoInicial,
  registrarVentaEnEstado,
  turnoAbiertoDe,
  ventaPublica,
} from "./estado.js";
import { NOMBRE_IMPUESTO, ahora, codigoDemo, contiene, hoy, noEncontrado, pagina, qrDian, sinContenido, sumarDias, uuid } from "./util.js";

const ID_RUTA = "(?<id>[0-9a-f-]{36})";
const r = (method, path, handler) => ({ method, path: new RegExp(`^/api/v1${path}$`), handler });
const ref = (x) => ({ id: x.id, nombre: x.nombre });
const redondear = (v) => Math.round(v * 100) / 100;

const UNIDADES = { 94: "Unidad", KGM: "Kilogramo", GRM: "Gramo", LBR: "Libra", LTR: "Litro", MLT: "Mililitro", MTR: "Metro" };
const TIPOS_IDENTIFICACION = { 13: "Cédula de ciudadanía", 31: "NIT", 22: "Cédula de extranjería", 41: "Pasaporte" };
const opciones = (obj) => Object.entries(obj).map(([codigo, nombre]) => ({ codigo, nombre }));
const MEDIOS_CAJA = Object.fromEntries(Object.entries(MEDIOS_PAGO).filter(([c]) => c !== "credito"));
// Los medios que se cuentan en el arqueo del turno (los demas salen si se usaron).
const MEDIOS_ARQUEO = ["efectivo", "tarjeta_debito", "tarjeta_credito", "transferencia", "nequi"];

const LIMITES = { usuarios: 6, sedes: 2, bodegas: 1, cajas_total: 3, documentos_mes: 2500 };

/**
 * @param {object} opciones ver estadoInicial (soloPrincipal, sinTurno, primerIngreso).
 */
export function rutasDemo(opcionesEstado = {}) {
  const s = estadoInicial(opcionesEstado);
  const nuevoId = () => uuid(s.siguienteId++);

  // --- Ayudantes ---------------------------------------------------------------------
  const cajas = () => s.sedes.flatMap((sede) => sede.cajas.map((c) => ({ ...c, sede })));
  const uso = () => ({
    usuarios: s.usuarios.filter((u) => u.estado === "activo").length,
    sedes: s.sedes.filter((x) => x.tipo === "punto_venta" && x.estado === "activa").length,
    bodegas: s.sedes.filter((x) => x.tipo === "bodega" && x.estado === "activa").length,
    cajas: cajas().filter((c) => c.estado === "activa").length,
  });
  const entitlements = () => ({
    puede_operar: true,
    motivo_bloqueo: null,
    empresa_estado: "activo",
    suscripcion_estado: "activa",
    plan_codigo: "pro",
    plan_nombre: "Pro",
    periodicidad: "anual",
    periodo_inicio: "2026-11-01",
    periodo_fin: "2027-10-31",
    limites: LIMITES,
    uso: uso(),
    adicionales: {},
    modulos: EMPRESA_DEMO.modulos,
    documentos: { cupo_mes: 2500, consumidos_mes: 812 + s.ventas.length, bolsas_disponibles: 0, regla_excedente: "cobro_por_documento", precio_documento_extra: 120 },
  });
  const me = () => ({
    id: s.me.id,
    nombre: s.me.nombre,
    email: s.me.email,
    user_type: "tenant",
    rol: s.me.rol,
    empresa: { id: EMPRESA_DEMO.id, razon_social: EMPRESA_DEMO.razon_social, nombre_comercial: EMPRESA_DEMO.nombre_comercial, estado: "activo", regimen_fiscal: "48", modulos: EMPRESA_DEMO.modulos },
    debe_cambiar_password: s.me.debe_cambiar_password,
    permisos_extra: [],
  });
  const resolucionDeCaja = (cajaId) => s.resoluciones.find((x) => x.caja.id === cajaId);

  function turnoResponse(t) {
    const ventas = s.ventas.filter((v) => v._turnoId === t.id);
    const devoluciones = s.devoluciones.filter((d) => d._turnoId === t.id);
    const porMedio = {};
    for (const v of ventas) {
      for (const p of v.pagos) porMedio[p.medio] = (porMedio[p.medio] || 0) + p.valor - (p.medio === "efectivo" ? v.cambio : 0);
    }
    const devPorMedio = {};
    for (const d of devoluciones) devPorMedio[d.medio_reintegro] = (devPorMedio[d.medio_reintegro] || 0) + d.total;
    const entradas = t.movimientos.filter((m) => m.tipo === "entrada").reduce((a, m) => a + m.valor, 0);
    const salidas = t.movimientos.filter((m) => m.tipo === "salida").reduce((a, m) => a + m.valor, 0);
    const medios = [...new Set([...MEDIOS_ARQUEO, ...Object.keys(porMedio)])].filter((m) => m !== "credito");
    const resumen = medios.map((medio) => {
      const ventasMedio = porMedio[medio] || 0;
      const dev = devPorMedio[medio] || 0;
      const esperado = medio === "efectivo" ? t.base + ventasMedio + entradas - salidas - dev : ventasMedio - dev;
      const contado = t.conteo?.[medio] ?? null;
      return {
        medio,
        medio_nombre: MEDIOS_CAJA[medio],
        ventas: ventasMedio,
        devoluciones: dev,
        abonos: 0,
        esperado,
        contado,
        diferencia: contado === null ? null : contado - esperado,
      };
    });
    const diferencia = t.estado === "cerrado" ? resumen.reduce((a, x) => a + (x.diferencia || 0), 0) : null;
    return {
      id: t.id,
      numero: t.numero,
      caja: t.caja,
      sede: t.sede,
      usuario_id: t.usuario_id,
      usuario_nombre: t.usuario_nombre,
      fecha: t.fecha,
      abierto_en: t.abierto_en,
      base: t.base,
      estado: t.estado,
      vencido: t.vencido,
      cerrado_en: t.cerrado_en,
      cerrado_por_nombre: t.cerrado_por_nombre,
      nota_cierre: t.nota_cierre,
      cantidad_ventas: ventas.length,
      total_ventas: ventas.reduce((a, v) => a + v.total, 0),
      entradas,
      salidas,
      devoluciones: devoluciones.reduce((a, d) => a + d.total, 0),
      abonos: 0,
      ventas_credito: 0,
      movimientos: t.movimientos,
      resumen,
      diferencia_total: diferencia,
    };
  }

  function cajaVenta(c) {
    const t = turnoAbiertoDe(s, c.id);
    const res = resolucionDeCaja(c.id);
    return {
      id: c.id,
      nombre: c.nombre,
      sede: ref(c.sede),
      formato_impresion: c.formato_impresion,
      turno: t ? { id: t.id, numero: t.numero, usuario_id: t.usuario_id, usuario_nombre: t.usuario_nombre, fecha: t.fecha, vencido: false } : null,
      resolucion_aviso: res ? null : "No tiene resolución de facturación: configúrala en Sedes y cajas.",
      puede_facturar: Boolean(res),
    };
  }

  const existencia = (sedeId, productoId) => s.existencias[`${sedeId}:${productoId}`] ?? 0;
  const moverExistencia = (sedeId, productoId, delta) => {
    s.existencias[`${sedeId}:${productoId}`] = redondear(existencia(sedeId, productoId) + delta);
  };

  function configuracionVentas() {
    return {
      ventas_sin_documento: s.config.ventas_sin_documento,
      roles_sin_documento: ["propietario", "administrador"],
      puede_vender_sin_documento: s.config.ventas_sin_documento,
      descuento_maximo: 100,
      topes_descuento: { propietario: 100, administrador: 30, cajero: 5, auxiliar: 5 },
      roles_autorizan_egresos: ["propietario", "administrador"],
      roles_autorizan_devoluciones: ["propietario", "administrador"],
      roles_autorizan_credito: ["propietario", "administrador"],
      tiquete_mensaje: s.config.tiquete_mensaje,
      controla_inventario: true,
      aviso_sin_documento:
        "Quienes están obligados a facturar deben soportar cada venta con factura electrónica o con Documento Equivalente POS electrónico. Vender sin documento puede acarrear sanciones de la DIAN, incluido el cierre del establecimiento (art. 657 del Estatuto Tributario). Usa esta opción solo si no estás obligado a facturar o para remisiones que facturarás después. La responsabilidad es de la empresa.",
      medios_pago: opciones(MEDIOS_PAGO),
      tipos_identificacion: opciones(TIPOS_IDENTIFICACION),
      empresa: {
        razon_social: EMPRESA_DEMO.razon_social,
        nombre_comercial: EMPRESA_DEMO.nombre_comercial,
        tipo_identificacion: EMPRESA_DEMO.tipo_identificacion,
        numero_identificacion: EMPRESA_DEMO.numero_identificacion,
        digito_verificacion: EMPRESA_DEMO.digito_verificacion,
        direccion: EMPRESA_DEMO.direccion,
        telefono: EMPRESA_DEMO.telefono,
        regimen_fiscal: EMPRESA_DEMO.regimen_fiscal,
      },
    };
  }

  const itemVenta = (v) => ({
    id: v.id,
    numero: v.numero,
    numero_remision: v.numero_remision,
    numero_documento: v.numero_documento,
    estado: v.estado,
    tipo_documento: v.tipo_documento,
    estado_dian: v.estado_dian,
    fecha: v.fecha,
    sede: v.sede,
    caja: v.caja,
    usuario_nombre: v.usuario_nombre,
    cliente_nombre: v.cliente.nombre,
    total: v.total,
    saldo_credito: 0,
    medios: v.pagos.map((p) => p.medio_nombre),
  });

  // --- Compras -------------------------------------------------------------------------
  function armarCompra(body) {
    const proveedor = s.proveedores.find((p) => p.id === body.proveedor_id) || s.proveedores[0];
    const sede = s.sedes.find((x) => x.id === body.sede_id) || s.sedes[0];
    const llego = Boolean(body.recepcion);
    const lineas = body.lineas.map((l) => {
      const prod = s.productos.find((p) => p.id === l.producto_id);
      const pres = prod.presentaciones.find((x) => x.id === l.presentacion_id) || null;
      const subtotal = redondear(l.cantidad * l.costo_unitario);
      const impuesto = redondear((subtotal * l.tarifa_iva) / 100);
      return {
        id: nuevoId(),
        producto_id: prod.id,
        presentacion_id: pres?.id || null,
        codigo: prod.codigo,
        nombre: prod.nombre,
        presentacion_nombre: pres?.nombre || null,
        factor: pres ? pres.factor : 1,
        cantidad: l.cantidad,
        cantidad_recibida: llego ? l.cantidad : 0,
        pendiente: llego ? 0 : l.cantidad,
        costo_unitario: l.costo_unitario,
        tarifa_iva: l.tarifa_iva,
        subtotal,
        impuesto,
        total: redondear(subtotal + impuesto),
      };
    });
    const subtotal = redondear(lineas.reduce((a, l) => a + l.subtotal, 0));
    const impuestos = redondear(lineas.reduce((a, l) => a + l.impuesto, 0));
    const total = redondear(subtotal + impuestos);
    const compra = {
      id: nuevoId(),
      numero: s.siguienteCompra++,
      sede: ref(sede),
      proveedor: { id: proveedor.id, nombre: proveedor.nombre, numero_identificacion: proveedor.numero_identificacion },
      fecha: body.fecha,
      fecha_esperada: body.fecha_esperada,
      estado: llego ? "recibida" : "pedido",
      total,
      total_recibido: llego ? total : 0,
      facturas: llego ? [body.recepcion.numero_factura] : [],
      subtotal,
      impuestos,
      nota: body.nota,
      usuario_nombre: s.me.nombre,
      motivo: null,
      cerrada_en: null,
      anulada_en: null,
      creado: ahora(),
      lineas,
      recepciones: llego
        ? [
            {
              id: nuevoId(),
              numero: 1,
              numero_factura: body.recepcion.numero_factura,
              fecha_factura: body.recepcion.fecha_factura,
              subtotal,
              impuestos,
              total,
              estado: "activa",
              nota: null,
              usuario_nombre: s.me.nombre,
              creado: ahora(),
              anulada_en: null,
              anulada_por_nombre: null,
              motivo_anulacion: null,
              iva_descontable: impuestos,
              iva_costo: 0,
              regimen_fiscal: "48",
              lineas: lineas.map((l) => ({
                compra_linea_id: l.id,
                producto_id: l.producto_id,
                codigo: l.codigo,
                nombre: l.nombre,
                presentacion_nombre: l.presentacion_nombre,
                factor: l.factor,
                cantidad: l.cantidad,
                costo_unitario: l.costo_unitario,
                tarifa_iva: l.tarifa_iva,
                subtotal: l.subtotal,
                impuesto: l.impuesto,
                total: l.total,
                iva_descontable: l.impuesto,
                iva_costo: 0,
              })),
            },
          ]
        : [],
    };
    if (llego) lineas.forEach((l) => moverExistencia(sede.id, l.producto_id, l.cantidad * l.factor));
    return compra;
  }

  // --- Reportes ---------------------------------------------------------------------------
  function reporteVentas(query) {
    const desde = query.get("desde") || hoy();
    const hasta = query.get("hasta") || hoy();
    const dias = [];
    for (let f = desde; f <= hasta && dias.length < 92; f = sumarDias(f, 1)) dias.push(f);
    const porDia = dias.map((fecha) => {
      if (fecha === hoy()) {
        const deHoy = s.ventas.filter((v) => v.fecha.slice(0, 10) === hoy() || v.fecha.startsWith(hoy()));
        return { fecha, cantidad: deHoy.length, total: deHoy.reduce((a, v) => a + v.total, 0) };
      }
      const n = Number(fecha.replaceAll("-", ""));
      const domingo = new Date(`${fecha}T12:00:00Z`).getUTCDay() === 0;
      const cantidad = (domingo ? 38 : 64) + (n % 23);
      return { fecha, cantidad, total: cantidad * (21000 + ((n * 37) % 6000)) };
    });
    const cantidad = porDia.reduce((a, d) => a + d.cantidad, 0);
    const brutas = porDia.reduce((a, d) => a + d.total, 0);
    const devoluciones = cantidad >= 50 ? Math.round(brutas * 0.012) : 0;
    const netas = brutas - devoluciones;
    const reparto = (total, partes) => partes.map(([k, p]) => [k, Math.round(total * p)]);
    const fila = (id, nombre, p) => ({ id, nombre, cantidad: Math.round(cantidad * p), total: Math.round(brutas * p), devoluciones: Math.round(devoluciones * p), netas: Math.round(netas * p) });
    const costoTotal = Math.round((netas / 1.1) * 0.74);
    const sinImpuestos = Math.round(netas / 1.1);
    const productosVendidos = s.productos.slice(0, 10).map((p, i) => {
      const peso = [0.16, 0.14, 0.12, 0.11, 0.1, 0.09, 0.08, 0.07, 0.07, 0.06][i];
      const ventas = Math.round(netas * peso);
      const sin = Math.round(ventas / 1.1);
      const costo = Math.round(sin * (p.costo / (p.precio / 1.1)));
      return { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, categoria: p.categoria_nombre, unidades: Math.round(ventas / p.precio), ventas, ventas_sin_impuestos: sin, costo, utilidad: sin - costo, margen: redondear(((sin - costo) / sin) * 100) };
    });
    const porCategoria = s.categorias.map((c) => {
      const del = productosVendidos.filter((p) => p.categoria === c.nombre);
      const ventas = del.reduce((a, p) => a + p.ventas, 0);
      const sin = del.reduce((a, p) => a + p.ventas_sin_impuestos, 0);
      const costo = del.reduce((a, p) => a + p.costo, 0);
      return { nombre: c.nombre, ventas, ventas_sin_impuestos: sin, costo, utilidad: sin - costo, margen: sin ? redondear(((sin - costo) / sin) * 100) : null };
    }).filter((c) => c.ventas > 0);
    const medios = reparto(netas, [["efectivo", 0.46], ["tarjeta_debito", 0.22], ["transferencia", 0.12], ["nequi", 0.11], ["tarjeta_credito", 0.06], ["daviplata", 0.03]]);
    return {
      desde,
      hasta,
      resumen: {
        cantidad_ventas: cantidad,
        ventas_brutas: brutas,
        devoluciones,
        cantidad_devoluciones: devoluciones ? Math.ceil(cantidad * 0.01) : 0,
        ventas_netas: netas,
        impuestos: Math.round(netas - netas / 1.1),
        descuentos: Math.round(brutas * 0.008),
        ticket_promedio: cantidad ? Math.round(brutas / cantidad) : 0,
        facturas: cantidad,
        valor_facturas: brutas,
        remisiones: 0,
        valor_remisiones: 0,
        vendido_a_credito: 0,
      },
      por_dia: porDia,
      por_sede: [fila(ID.sedePrincipal, "Principal", 0.64), fila(ID.sedeNorte, "Norte", 0.36)],
      por_caja: [fila(ID.caja1, "Caja 1 · Principal", 0.38), fila(ID.caja2, "Caja 2 · Principal", 0.26), fila(ID.cajaNorte, "Caja 1 · Norte", 0.36)],
      por_cajero: [fila(uuid(12), "Carlos Pérez", 0.44), fila(uuid(13), "Luisa Torres", 0.36), fila(uuid(10), "Andrea Rojas", 0.2)],
      por_medio: medios.map(([medio, ventas]) => ({ medio, nombre: MEDIOS_PAGO[medio], ventas, devoluciones: 0, neto: ventas })),
      facturas_dian: { aceptadas: cantidad, en_proceso: 0, rechazadas: 0 },
      notas_credito_dian: { aceptadas: Math.round(cantidad * 0.01), en_proceso: 0, rechazadas: 0 },
      avanzados: true,
      utilidad: { ventas_sin_impuestos: sinImpuestos, costo: costoTotal, utilidad: sinImpuestos - costoTotal, margen: redondear(((sinImpuestos - costoTotal) / sinImpuestos) * 100) },
      por_producto: productosVendidos,
      por_categoria: porCategoria,
      comparativo: { desde: sumarDias(desde, -dias.length), hasta: sumarDias(desde, -1), cantidad_ventas: Math.round(cantidad * 0.93), ventas_netas: Math.round(netas * 0.91), utilidad: Math.round((sinImpuestos - costoTotal) * 0.9), variacion_ventas: 9.9, variacion_utilidad: 11.1 },
    };
  }

  // --- Rutas ------------------------------------------------------------------------------
  return [
    // Sesion
    r("POST", "/auth/login", () => ({ access_token: "demo-access", refresh_token: "demo-refresh", token_type: "bearer", debe_cambiar_password: s.me.debe_cambiar_password })),
    r("POST", "/auth/refresh", () => ({ access_token: "demo-access", refresh_token: "demo-refresh", token_type: "bearer", debe_cambiar_password: false })),
    r("GET", "/auth/me", me),
    r("POST", "/auth/logout", sinContenido),
    r("POST", "/auth/forgot-password", sinContenido),
    r("POST", "/auth/change-password", () => {
      s.me.debe_cambiar_password = false;
      return sinContenido();
    }),
    r("GET", "/auth/cajeros", () => s.usuarios.filter((u) => u.estado === "activo" && u.tiene_pin).map((u) => ({ id: u.id, nombre: u.nombre, rol: u.rol }))),

    // Plan y empresa
    r("GET", "/mi-plan", () => ({
      entitlements: entitlements(),
      modulos: [
        { codigo: "inventario", nombre: "Inventario", descripcion: "Existencias por sede con costo PEPS.", contratado: true, incluido_en: ["Pro"] },
        { codigo: "compras", nombre: "Compras y proveedores", descripcion: null, contratado: true, incluido_en: ["Pro"] },
        { codigo: "multisede", nombre: "Varias sedes y traslados", descripcion: null, contratado: true, incluido_en: ["Pro"] },
      ],
    })),
    r("GET", "/estado-cuenta", () => null),

    // Sedes y cajas
    r("GET", "/sedes", () => s.sedes.map((x) => ({ ...x, cajas: x.cajas.map((c) => ({ ...c })) }))),
    r("POST", "/sedes", ({ body }) => {
      const sede = { id: nuevoId(), nombre: body.nombre, direccion: body.direccion, telefono: body.telefono, tipo: body.tipo, estado: "activa", cajas: [] };
      if (body.caja_nombre) sede.cajas.push({ id: nuevoId(), sede_id: sede.id, nombre: body.caja_nombre, estado: "activa", formato_impresion: "80", prefijo_remision: `R${cajas().length + 1}`, siguiente_remision: 1 });
      s.sedes.splice(s.sedes.filter((x) => x.tipo === "punto_venta").length, 0, sede);
      return { status: 201, body: sede };
    }),
    r("PUT", `/sedes/${ID_RUTA}`, ({ params, body }) => {
      const sede = s.sedes.find((x) => x.id === params.id);
      Object.assign(sede, { nombre: body.nombre, direccion: body.direccion, telefono: body.telefono });
      return sede;
    }),
    r("POST", "/cajas", ({ body }) => {
      const sede = s.sedes.find((x) => x.id === body.sede_id);
      const c = { id: nuevoId(), sede_id: sede.id, nombre: body.nombre, estado: "activa", formato_impresion: "80", prefijo_remision: `R${cajas().length + 1}`, siguiente_remision: 1 };
      sede.cajas.push(c);
      return { status: 201, body: c };
    }),
    r("PUT", `/cajas/${ID_RUTA}/resolucion`, ({ params, body }) => {
      const { caja, sede } = buscarCaja(s, params.id);
      const anterior = resolucionDeCaja(caja.id);
      const res = {
        id: anterior?.id || nuevoId(),
        caja: ref(caja),
        sede: ref(sede),
        ...body,
        siguiente: body.siguiente || body.rango_desde,
        disponibles: body.rango_hasta - (body.siguiente || body.rango_desde) + 1,
        estado: "vigente",
        aviso: null,
      };
      s.resoluciones = [...s.resoluciones.filter((x) => x.caja.id !== caja.id), res];
      return res;
    }),
    r("PUT", `/cajas/${ID_RUTA}`, ({ params, body }) => {
      const { caja } = buscarCaja(s, params.id);
      Object.assign(caja, Object.fromEntries(Object.entries(body).filter(([k, v]) => v !== null && v !== undefined && k !== "sede_id")));
      return caja;
    }),

    // Resoluciones
    r("GET", "/resoluciones", () => s.resoluciones),
    r("GET", "/resoluciones/dian", () => {
      const enUso = (prefijo) => {
        const res = s.resoluciones.find((x) => x.prefijo === prefijo);
        return res ? `${res.caja.nombre} (${res.sede.nombre})` : null;
      };
      return [
        ["18764000012001", "PA", "2026-06-03"],
        ["18764000012002", "PB", "2026-06-03"],
        ["18764000012003", "NA", "2026-12-01"],
      ].map(([numero, prefijo, desde]) => ({
        numero,
        prefijo,
        desde: 1,
        hasta: 5000,
        vigente_desde: desde,
        vigente_hasta: sumarDias(desde, 730),
        clave_tecnica: codigoDemo(`clave-${prefijo}`, 64),
        caja_en_uso: enUso(prefijo),
      }));
    }),

    // Usuarios y permisos
    r("GET", "/usuarios/permisos", () => ({
      descuento_maximo: { propietario: 100, administrador: 30, cajero: 5 },
      ventas_sin_documento: s.config.ventas_sin_documento,
      roles_sin_documento: ["propietario", "administrador"],
      roles_autorizan_egresos: ["propietario", "administrador"],
      roles_autorizan_devoluciones: ["propietario", "administrador"],
      roles_autorizan_credito: ["propietario", "administrador"],
    })),
    r("GET", "/usuarios", () => s.usuarios),
    r("POST", "/usuarios", ({ body }) => {
      const u = { id: nuevoId(), nombre: body.nombre, email: body.email, rol: body.rol, estado: "activo", tiene_pin: Boolean(body.pin), caja_ids: [], todas_las_sedes: false, sede_ids: [], permisos_extra: [] };
      s.usuarios.push(u);
      return { status: 201, body: u };
    }),
    r("PUT", `/usuarios/${ID_RUTA}/cajas`, ({ params, body }) => {
      const u = s.usuarios.find((x) => x.id === params.id);
      u.caja_ids = body.caja_ids;
      return u;
    }),
    r("PUT", `/usuarios/${ID_RUTA}/acceso`, ({ params, body }) => {
      const u = s.usuarios.find((x) => x.id === params.id);
      Object.assign(u, body);
      return u;
    }),
    r("PATCH", `/usuarios/${ID_RUTA}/estado`, ({ params, body }) => {
      const u = s.usuarios.find((x) => x.id === params.id);
      u.estado = body.activo ? "activo" : "inactivo";
      return u;
    }),
    r("PUT", `/usuarios/${ID_RUTA}`, ({ params, body }) => {
      const u = s.usuarios.find((x) => x.id === params.id);
      Object.assign(u, { nombre: body.nombre, email: body.email, rol: body.rol, tiene_pin: u.tiene_pin || Boolean(body.pin) });
      return u;
    }),

    // Catalogo
    r("GET", "/categorias", () => s.categorias.map((c) => ({ ...c, productos: s.productos.filter((p) => p.categoria_id === c.id).length }))),
    r("GET", "/productos/opciones", () => ({ impuestos: opciones(NOMBRE_IMPUESTO), unidades: opciones(UNIDADES) })),
    r("GET", "/productos/plantilla", () => ({ archivo: Buffer.from("plantilla demo"), contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })),
    r("POST", "/productos/importar", ({ body }) => {
      const resumen = { total_filas: 148, nuevos: 136, actualizados: 12, categorias_nuevas: 3, errores: [], aplicado: Boolean(body.confirmar) };
      if (body.confirmar) {
        // Algunos de los nuevos, para que se vean en la lista.
        [
          ["LEN500", "Lentejas 500 g", "Despensa", 4800, "excluido"],
          ["FRI500", "Fríjol bola roja 500 g", "Despensa", 7200, "excluido"],
          ["JAB3", "Jabón de baño x3", "Aseo", 8900, "iva_19"],
        ].forEach(([codigo, nombre, categoria, precio, impuesto]) => {
          const cat = s.categorias.find((c) => c.nombre === categoria);
          s.productos.unshift({ id: nuevoId(), codigo, nombre, descripcion: null, categoria_id: cat.id, categoria_nombre: cat.nombre, unidad: "94", costo: Math.round(precio * 0.75), precio, impuesto, codigos_barras: [], estado: "activo", permite_fracciones: false, vender_sin_existencia: null, presentaciones: [] });
        });
      }
      return resumen;
    }),
    r("GET", "/productos", ({ query }) => {
      const q = query.get("q");
      const lista = s.productos.filter(
        (p) =>
          (!q || contiene(p.nombre, q) || contiene(p.codigo, q) || p.codigos_barras.includes(q) || p.presentaciones.some((x) => x.codigos_barras.includes(q))) &&
          (!query.get("categoria_id") || p.categoria_id === query.get("categoria_id")) &&
          (!query.get("estado") || p.estado === query.get("estado")),
      );
      return pagina(lista, query);
    }),
    r("GET", `/productos/${ID_RUTA}`, ({ params }) => s.productos.find((p) => p.id === params.id) || noEncontrado("Producto")),
    r("POST", "/productos", ({ body }) => {
      const cat = s.categorias.find((c) => c.id === body.categoria_id);
      const p = {
        id: nuevoId(),
        ...body,
        descripcion: body.descripcion,
        categoria_nombre: cat?.nombre || null,
        estado: "activo",
        permite_fracciones: Boolean(body.permite_fracciones),
        presentaciones: (body.presentaciones || []).map((x) => ({ id: nuevoId(), ...x })),
      };
      s.productos.unshift(p);
      return { status: 201, body: p };
    }),

    // Inventario y traslados
    r("GET", "/inventario/opciones", () => ({
      motivos_ajuste: opciones({ conteo: "Conteo físico", vencido: "Producto vencido", averia: "Avería", perdida: "Pérdida o robo", consumo: "Consumo interno" }),
      tipos_movimiento: opciones({ venta: "Venta", compra: "Compra", ajuste: "Ajuste", traslado_entrada: "Traslado (entrada)", traslado_salida: "Traslado (salida)", devolucion: "Devolución" }),
    })),
    r("GET", "/inventario/configuracion", () => ({ vender_sin_existencia: true })),
    r("GET", "/inventario", ({ query }) => {
      const sedeId = query.get("sede_id") || ID.sedePrincipal;
      const q = query.get("q");
      const items = s.productos
        .filter((p) => !q || contiene(p.nombre, q) || contiene(p.codigo, q))
        .map((p) => {
          const cantidad = existencia(sedeId, p.id);
          const minimo = p.unidad === "KGM" ? 5 : 24;
          return {
            producto_id: p.id,
            codigo: p.codigo,
            nombre: p.nombre,
            categoria_nombre: p.categoria_nombre,
            unidad: p.unidad,
            estado: p.estado,
            permite_fracciones: p.permite_fracciones,
            costo: p.costo,
            precio: p.precio,
            cantidad,
            valor: Math.round(cantidad * p.costo),
            stock_minimo: minimo,
            bajo_minimo: cantidad < minimo,
          };
        });
      return {
        sede_id: sedeId,
        ...pagina(items, query),
        resumen: {
          productos: items.length,
          con_existencia: items.filter((i) => i.cantidad > 0).length,
          bajo_minimo: items.filter((i) => i.bajo_minimo).length,
          valor_costo: items.reduce((a, i) => a + i.valor, 0),
        },
      };
    }),
    r("GET", `/inventario/${ID_RUTA}/kardex`, ({ params, query }) => {
      const p = s.productos.find((x) => x.id === params.id);
      const sedeId = query.get("sede_id") || ID.sedePrincipal;
      const sede = s.sedes.find((x) => x.id === sedeId);
      const saldoHoy = existencia(sedeId, p.id);
      const movs = [
        ["compra", "Compra", 48, sumarDias(hoy(), -9), "Compra #71"],
        ["venta", "Venta", -6, sumarDias(hoy(), -6), null],
        ["traslado_salida", "Traslado (salida)", -12, sumarDias(hoy(), -4), "Traslado #20"],
        ["venta", "Venta", -9, sumarDias(hoy(), -2), null],
        ["venta", "Venta", -5, sumarDias(hoy(), -1), null],
      ];
      let saldo = saldoHoy - movs.reduce((a, m) => a + m[2], 0);
      const items = movs.map(([tipo, tipoNombre, cantidad, fecha, documento], i) => {
        saldo += cantidad;
        return {
          id: uuid(900 + i),
          fecha: `${fecha}T${10 + i}:15:00-05:00`,
          sede_id: sedeId,
          sede_nombre: sede.nombre,
          tipo,
          tipo_nombre: tipoNombre,
          cantidad,
          saldo,
          costo_unitario: p.costo,
          costo_total: Math.round(Math.abs(cantidad) * p.costo),
          documento_tipo: documento ? tipo : null,
          documento_id: null,
          documento_numero: documento ? Number(documento.split("#")[1]) : null,
          motivo_nombre: null,
          nota: null,
          usuario_nombre: i % 2 ? "Carlos Pérez" : "Marta Díaz",
        };
      });
      return {
        producto_id: p.id,
        codigo: p.codigo,
        nombre: p.nombre,
        unidad: p.unidad,
        costo: p.costo,
        existencia: saldoHoy,
        valor: Math.round(saldoHoy * p.costo),
        capas: [{ sede_nombre: sede.nombre, fecha_entrada: `${sumarDias(hoy(), -9)}T10:15:00-05:00`, cantidad: 48, restante: saldoHoy, costo_unitario: p.costo, documento_tipo: "compra", documento_id: null, documento_numero: 71 }],
        items: items.reverse(),
        total: items.length,
        page: 1,
        size: 50,
      };
    }),
    r("GET", "/traslados", ({ query }) => pagina(s.traslados, query)),
    r("POST", "/traslados", ({ body }) => {
      const origen = s.sedes.find((x) => x.id === body.sede_origen_id);
      const destino = s.sedes.find((x) => x.id === body.sede_destino_id);
      const lineas = body.lineas.map((l) => {
        const p = s.productos.find((x) => x.id === l.producto_id);
        moverExistencia(origen.id, p.id, -l.cantidad);
        moverExistencia(destino.id, p.id, l.cantidad);
        return { producto_id: p.id, codigo: p.codigo, nombre: p.nombre, cantidad: l.cantidad, costo_unitario: p.costo, costo_total: Math.round(l.cantidad * p.costo) };
      });
      const t = {
        id: nuevoId(),
        numero: s.siguienteTraslado++,
        fecha: ahora(),
        sede_origen: ref(origen),
        sede_destino: ref(destino),
        nota: body.nota,
        usuario_nombre: s.me.nombre,
        lineas,
        total_unidades: lineas.reduce((a, l) => a + l.cantidad, 0),
        costo_total: lineas.reduce((a, l) => a + l.costo_total, 0),
      };
      s.traslados.unshift(t);
      return { status: 201, body: t };
    }),
    r("GET", `/traslados/${ID_RUTA}`, ({ params }) => s.traslados.find((t) => t.id === params.id) || noEncontrado("Traslado")),

    // Proveedores y compras
    r("GET", "/compras/opciones", () => ({ tipos_identificacion: opciones(TIPOS_IDENTIFICACION), tarifas_iva: [0, 5, 19], regimen_fiscal: "48" })),
    r("GET", "/compras/iva", ({ query }) => ({
      desde: query.desde || hoy(), hasta: query.hasta || hoy(), facturas: 4,
      tarifas: [
        { tarifa: 19, base: 1840000, iva: 349600, descontable: 349600, al_costo: 0 },
        { tarifa: 5, base: 420000, iva: 21000, descontable: 21000, al_costo: 0 },
        { tarifa: 0, base: 610000, iva: 0, descontable: 0, al_costo: 0 },
      ],
      base: 2870000, iva: 370600, descontable: 370600, al_costo: 0,
    })),
    r("GET", "/proveedores", ({ query }) => pagina(s.proveedores, query, 100)),
    r("GET", "/compras", ({ query }) => pagina(s.compras, query)),
    r("POST", "/compras", ({ body }) => {
      const compra = armarCompra(body);
      s.compras.unshift(compra);
      return { status: 201, body: compra };
    }),
    r("GET", `/compras/${ID_RUTA}`, ({ params }) => s.compras.find((c) => c.id === params.id) || noEncontrado("Compra")),

    // Clientes
    r("GET", "/clientes", ({ query }) => {
      const q = query.get("q");
      return pagina(s.clientes.filter((c) => !q || contiene(c.nombre, q) || c.numero_identificacion.includes(q)), query);
    }),
    r("POST", "/clientes", ({ body }) => {
      const c = { id: nuevoId(), ...body, estado: "activo", credito_autorizado: false, cupo_credito: 0, plazo_credito_dias: 30, saldo_credito: 0, disponible_credito: 0 };
      s.clientes.unshift(c);
      return { status: 201, body: c };
    }),

    // Ventas
    r("GET", "/ventas/configuracion", configuracionVentas),
    r("PUT", "/ventas/configuracion", ({ body }) => {
      s.config.ventas_sin_documento = Boolean(body.ventas_sin_documento);
      s.config.tiquete_mensaje = body.tiquete_mensaje;
      return configuracionVentas();
    }),
    r("POST", "/ventas", ({ body, headers }) => {
      const v = registrarVentaEnEstado(s, {
        id: headers["idempotency-key"],
        cajaId: body.caja_id,
        clienteId: body.cliente_id,
        lineas: body.lineas,
        pagos: body.pagos,
        descuentoGlobal: Number(body.descuento_global) || 0,
        tipoDocumento: body.tipo_documento,
      });
      // La DIAN responde unos segundos despues (la caja consulta cada 2 s).
      setTimeout(() => aceptarVenta(v), 2500);
      return { status: 201, body: ventaPublica(v) };
    }),
    r("GET", "/ventas", ({ query }) => {
      const q = query.get("q");
      const lista = s.ventas.filter((v) => !q || contiene(v.cliente.nombre, q) || contiene(v.numero_documento, q) || String(v.numero) === q).map(itemVenta);
      return { ...pagina(lista, query), valor_total: lista.reduce((a, v) => a + v.total, 0) };
    }),
    r("GET", `/ventas/${ID_RUTA}`, ({ params }) => {
      const v = s.ventas.find((x) => x.id === params.id);
      return v ? ventaPublica(v) : noEncontrado("Venta");
    }),
    r("POST", `/ventas/${ID_RUTA}/devoluciones`, ({ params, body }) => {
      const v = s.ventas.find((x) => x.id === params.id);
      const autorizo = s.usuarios.find((u) => u.id === body.autorizacion?.usuario_id);
      const lineas = body.lineas.map((d) => {
        const l = v.lineas.find((x) => x.id === d.venta_linea_id);
        l.cantidad_devuelta += d.cantidad;
        const total = Math.round((l.total * d.cantidad) / l.cantidad);
        const subtotal = redondear(total / (1 + l.tarifa_impuesto / 100));
        return { venta_linea_id: l.id, codigo: l.codigo, nombre: l.nombre, presentacion_nombre: l.presentacion_nombre, cantidad: d.cantidad, precio_unitario: l.precio_unitario, tarifa_impuesto: l.tarifa_impuesto, subtotal, impuesto: redondear(total - subtotal), total };
      });
      const total = lineas.reduce((a, l) => a + l.total, 0);
      const numero = s.siguienteDevolucion++;
      const cude = codigoDemo(`cude-${numero}`);
      const turno = turnoAbiertoDe(s, v.caja.id);
      const d = {
        id: nuevoId(),
        numero,
        numero_documento: `NC${numero}`,
        tipo: "nota_credito",
        tipo_nombre: "Nota crédito electrónica",
        concepto: "1",
        concepto_nombre: "Devolución de parte de los bienes",
        estado_dian: "aceptada",
        cude,
        qr_dian: qrDian(cude),
        dian_mensaje: null,
        venta: { id: v.id, numero: v.numero, numero_documento: v.numero_documento, tipo_documento: v.tipo_documento, fecha: v.fecha, cliente_nombre: v.cliente.nombre, cliente_identificacion: v.cliente.identificacion },
        fecha: ahora(),
        sede: v.sede,
        caja: v.caja,
        turno_numero: turno?.numero ?? v.turno_numero,
        usuario_nombre: s.me.nombre,
        autorizado_por: autorizo?.nombre || null,
        motivo: body.motivo,
        medio_reintegro: body.medio_reintegro,
        medio_reintegro_nombre: MEDIOS_PAGO[body.medio_reintegro],
        subtotal: redondear(lineas.reduce((a, l) => a + l.subtotal, 0)),
        impuestos: redondear(lineas.reduce((a, l) => a + l.impuesto, 0)),
        total,
        lineas,
        _turnoId: turno?.id || null,
      };
      s.devoluciones.push(d);
      v.total_devuelto += total;
      v.estado = v.lineas.every((l) => l.cantidad_devuelta >= l.cantidad) ? "devuelta" : "devuelta_parcial";
      v.devoluciones.push({ id: d.id, numero, numero_documento: d.numero_documento, tipo: d.tipo, fecha: d.fecha, total });
      const { _turnoId, ...publica } = d;
      return { status: 201, body: publica };
    }),
    r("GET", `/devoluciones/${ID_RUTA}`, ({ params }) => {
      const d = s.devoluciones.find((x) => x.id === params.id);
      if (!d) return noEncontrado("Devolución");
      const { _turnoId, ...publica } = d;
      return publica;
    }),

    // Turnos
    r("GET", "/turnos/cajas", () => cajas().filter((c) => c.estado === "activa").map(cajaVenta)),
    r("GET", "/turnos/actual", ({ query }) => {
      const t = turnoAbiertoDe(s, query.get("caja_id"));
      return t ? turnoResponse(t) : null;
    }),
    r("POST", "/turnos", ({ body }) => {
      const { caja, sede } = buscarCaja(s, body.caja_id);
      const t = {
        id: nuevoId(),
        numero: 58,
        caja: ref(caja),
        sede: ref(sede),
        usuario_id: s.me.id,
        usuario_nombre: s.me.nombre,
        fecha: hoy(),
        abierto_en: ahora(),
        base: Number(body.base) || 0,
        estado: "abierto",
        vencido: false,
        cerrado_en: null,
        cerrado_por_nombre: null,
        nota_cierre: null,
        movimientos: [],
      };
      s.turnos.push(t);
      return { status: 201, body: turnoResponse(t) };
    }),
    r("POST", `/turnos/${ID_RUTA}/movimientos`, ({ params, body }) => {
      const t = s.turnos.find((x) => x.id === params.id);
      const autorizo = s.usuarios.find((u) => u.id === body.autorizacion?.usuario_id);
      t.movimientos.push({ id: nuevoId(), tipo: body.tipo, valor: Number(body.valor), motivo: body.motivo, usuario_nombre: s.me.nombre, autorizado_por_nombre: autorizo?.nombre || null, fecha: ahora() });
      return { status: 201, body: turnoResponse(t) };
    }),
    r("POST", `/turnos/${ID_RUTA}/cierre`, ({ params, body }) => {
      const t = s.turnos.find((x) => x.id === params.id);
      t.conteo = Object.fromEntries(body.conteo.map((c) => [c.medio, Number(c.contado)]));
      Object.assign(t, { estado: "cerrado", cerrado_en: ahora(), cerrado_por_nombre: s.me.nombre, nota_cierre: body.nota });
      return turnoResponse(t);
    }),
    r("GET", "/turnos", ({ query }) => {
      const anteriores = [56, 55, 54, 53].map((numero, i) => ({
        id: uuid(720 + i),
        numero,
        caja: { id: ID.caja1, nombre: "Caja 1" },
        sede: { id: ID.sedePrincipal, nombre: "Principal" },
        usuario_nombre: i % 2 ? "Carlos Pérez" : s.me.nombre,
        fecha: sumarDias(hoy(), -(i + 1)),
        abierto_en: `${sumarDias(hoy(), -(i + 1))}T07:00:00-05:00`,
        cerrado_en: `${sumarDias(hoy(), -(i + 1))}T20:10:00-05:00`,
        estado: "cerrado",
        vencido: false,
        total_ventas: [1842300, 1635900, 1904100, 1288500][i],
        diferencia_total: [0, -2000, 0, 0][i],
      }));
      const actuales = s.turnos.map((t) => {
        const x = turnoResponse(t);
        return { id: x.id, numero: x.numero, caja: x.caja, sede: x.sede, usuario_nombre: x.usuario_nombre, fecha: x.fecha, abierto_en: x.abierto_en, cerrado_en: x.cerrado_en, estado: x.estado, vencido: false, total_ventas: x.total_ventas, diferencia_total: x.diferencia_total };
      });
      return pagina([...actuales.reverse(), ...anteriores], query);
    }),
    r("GET", `/turnos/${ID_RUTA}`, ({ params }) => {
      const t = s.turnos.find((x) => x.id === params.id);
      return t ? turnoResponse(t) : noEncontrado("Turno");
    }),

    // Reportes
    r("GET", "/reportes/ventas", ({ query }) => reporteVentas(query)),
    r("GET", "/reportes/ventas.xlsx", () => ({ archivo: Buffer.from("reporte demo"), contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })),
  ];
}
