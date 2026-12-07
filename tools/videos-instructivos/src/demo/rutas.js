/**
 * Rutas del API simulado (ver ../mockApi.js). Cada grabacion parte de un
 * estado nuevo (estado.js), asi lo que el video crea aparece despues en los
 * listados y detalles. Las formas siguen apps/api/src/domain/*.py.
 */
import { aceptarFactura, estadoInicial, USUARIO_DEMO } from "./estado.js";
import {
  REFERENCIAS,
  ahora,
  calcularLinea,
  codigoDemo,
  hoy,
  noEncontrado,
  qrDian,
  sinContenido,
  totales,
  uuid,
} from "./util.js";

const TOKENS = { access_token: "demo-access", refresh_token: "demo-refresh", token_type: "bearer", debe_cambiar_password: false };
const ID = "(?<id>[\\w-]+)";
const r = (method, path, handler) => ({ method, path: new RegExp(`^/api/v1${path}$`), handler });

const TIPO_EVENTO_LABELS = { "030": "Acuse de recibo", "031": "Reclamo", "032": "Recibo del bien o servicio", "033": "Aceptación expresa", "034": "Aceptación tácita" };
const ESTADO_LABELS = { sin_evento: "Sin evento", factura_recibida: "Factura recibida", mercancia_recibida: "Mercancía recibida", aceptada: "Factura aceptada", rechazada: "Factura rechazada" };
const PERMITIDOS = { sin_evento: ["030"], factura_recibida: ["032"], mercancia_recibida: ["033", "031"], aceptada: [], rechazada: [] };
const ESTADO_TRAS_EVENTO = { "030": "factura_recibida", "032": "mercancia_recibida", "033": "aceptada", "031": "rechazada" };

/**
 * @param {object} opciones
 * @param {boolean} [opciones.primerIngreso] el login pide cambiar la contraseña temporal.
 */
export function rutasDemo({ primerIngreso = false, sinResolucion = false, resolucionVencida = false } = {}) {
  const s = estadoInicial();
  const resolucionBase = { ...s.resolucion };
  if (sinResolucion) s.resolucion = null;
  if (resolucionVencida) Object.assign(s.resolucion, { fecha_inicio: "2024-11-15", fecha_fin: "2026-11-15", consecutivo_actual: 4987 });
  const nuevoId = () => uuid(s.siguienteId++);
  let debeCambiar = primerIngreso;

  // --- Ayudantes de documentos ---------------------------------------------
  const factura = (id) => s.facturas.find((f) => f.id === id);
  const itemFactura = (f) => ({ id: f.id, cliente_nombre: f.cliente_nombre, fecha: f.fecha, numero_completo: f.numero_completo, estado: f.estado, total: f.total, cufe: f.cufe });

  function armarFactura(body, existente) {
    const cli = s.clientes.find((c) => c.id === body.cliente_id) || s.clientes[0];
    const lineas = (body.lineas || []).map((l) => {
      const prod = s.productos.find((p) => p.id === l.producto_id) || s.productos[0];
      return calcularLinea(nuevoId(), prod, Number(l.cantidad) || 1, l.precio_unitario ?? prod.precio);
    });
    return {
      id: existente?.id || nuevoId(),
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
      creado: existente?.creado || ahora(),
      lineas,
      ...totales(lineas),
    };
  }

  /** Nota credito/debito: las lineas apuntan a lineas de la factura. */
  function armarNota(f, body, existente) {
    const lineas = (body.lineas || [])
      .filter((l) => Number(l.cantidad) > 0)
      .map((l) => {
        const lf = f.lineas.find((x) => x.id === l.factura_linea_id) || f.lineas[0];
        const prod = { id: lf.producto_id, codigo: lf.codigo, nombre: lf.descripcion, unidad_medida: lf.unidad_medida, tributo: lf.tributo, tarifa_impuesto: lf.tarifa_impuesto };
        const { producto_id: _p, ...linea } = calcularLinea(nuevoId(), prod, Number(l.cantidad), lf.precio_unitario);
        return { ...linea, factura_linea_id: lf.id };
      });
    return {
      id: existente?.id || nuevoId(),
      factura_id: f.id,
      factura_numero_completo: f.numero_completo,
      factura_cufe: f.cufe,
      cliente_id: f.cliente_id,
      cliente_nombre: f.cliente_nombre,
      fecha: hoy(),
      motivo_codigo: body.motivo_codigo,
      consecutivo: null,
      numero_completo: null,
      estado: "borrador",
      cude: null,
      qr_code_content: null,
      razon_rechazo: null,
      notificaciones_dian: null,
      fecha_envio: null,
      fecha_respuesta: null,
      creado: existente?.creado || ahora(),
      lineas,
      ...totales(lineas),
    };
  }

  function aceptarNota(nota, prefijo, clave) {
    const consecutivo = ++s.consecutivos[clave];
    const numero = `${prefijo}${consecutivo}`;
    const cude = codigoDemo(numero);
    return { ...nota, consecutivo, numero_completo: numero, estado: "aceptada", cude, qr_code_content: qrDian(cude), fecha_envio: ahora(), fecha_respuesta: ahora() };
  }

  const itemNota = (n) => ({ id: n.id, factura_id: n.factura_id, factura_numero_completo: n.factura_numero_completo, cliente_nombre: n.cliente_nombre, fecha: n.fecha, motivo_codigo: n.motivo_codigo, numero_completo: n.numero_completo, estado: n.estado, total: n.total, cude: n.cude });

  function rutasNota(segmento, lista, prefijo, clave) {
    const buscar = (id) => s[lista].find((n) => n.id === id);
    return [
      r("GET", `/tenant/${segmento}`, ({ query }) =>
        s[lista].filter((n) => !query.get("factura_id") || n.factura_id === query.get("factura_id")).map(itemNota),
      ),
      r("GET", `/tenant/${segmento}/${ID}`, ({ params }) => buscar(params.id) || noEncontrado("Nota")),
      r("POST", `/tenant/facturas/${ID}/${segmento}`, ({ params, body }) => {
        const f = factura(params.id);
        if (!f) return noEncontrado("Factura");
        const nota = armarNota(f, body || {});
        s[lista].push(nota);
        return { status: 201, body: nota };
      }),
      r("PUT", `/tenant/${segmento}/${ID}`, ({ params, body }) => {
        const i = s[lista].findIndex((n) => n.id === params.id);
        if (i < 0) return noEncontrado("Nota");
        s[lista][i] = armarNota(factura(s[lista][i].factura_id), body || {}, s[lista][i]);
        return s[lista][i];
      }),
      r("POST", `/tenant/${segmento}/${ID}/enviar`, ({ params }) => {
        const i = s[lista].findIndex((n) => n.id === params.id);
        if (i < 0) return noEncontrado("Nota");
        s[lista][i] = aceptarNota(s[lista][i], prefijo, clave);
        return s[lista][i];
      }),
    ];
  }

  // --- Facturas recibidas ---------------------------------------------------
  const itemRecibida = (f) => {
    const { observaciones: _o, creado: _c, eventos: _e, ...item } = f;
    return { ...item, estado_label: ESTADO_LABELS[f.estado], eventos_permitidos: PERMITIDOS[f.estado] };
  };
  const detalleRecibida = (f) => ({ ...itemRecibida(f), observaciones: f.observaciones, creado: f.creado, eventos: f.eventos });

  function aplicarEvento(f, { tipo, claim_code = null, notas = null, generador = null }) {
    f.eventos.push({
      id: nuevoId(),
      tipo,
      tipo_label: TIPO_EVENTO_LABELS[tipo],
      numero: `EV${f.eventos.length + 1}-${f.numero}`,
      legal_status: "ACCEPTED",
      cude: codigoDemo(`${f.cufe}-${tipo}`),
      claim_code,
      notas,
      generador_nombres: generador?.nombres ?? null,
      generador_apellidos: generador?.apellidos ?? null,
      razon_rechazo: null,
      notificaciones_dian: null,
      origen: "ingefact",
      creado: ahora(),
    });
    f.estado = ESTADO_TRAS_EVENTO[tipo] || f.estado;
  }

  const candidatasEvento = ({ fecha_desde, fecha_hasta, proveedor_nit, tipo }) =>
    s.recibidas.filter(
      (f) =>
        f.fecha >= fecha_desde &&
        f.fecha <= fecha_hasta &&
        (!proveedor_nit || f.proveedor_nit === proveedor_nit) &&
        PERMITIDOS[f.estado].includes(tipo),
    );

  // --- Genericos ------------------------------------------------------------
  function crud(segmento, lista, que) {
    const buscar = (id) => s[lista].find((x) => x.id === id);
    return [
      r("GET", `/tenant/${segmento}`, () => s[lista]),
      r("GET", `/tenant/${segmento}/${ID}`, ({ params }) => buscar(params.id) || noEncontrado(que)),
      r("POST", `/tenant/${segmento}`, ({ body }) => {
        const nuevo = { ...body, id: nuevoId(), estado: "activo", creado: ahora() };
        s[lista].push(nuevo);
        return { status: 201, body: nuevo };
      }),
      r("PATCH", `/tenant/${segmento}/${ID}`, ({ params, body }) => {
        const x = buscar(params.id);
        if (!x) return noEncontrado(que);
        Object.assign(x, body);
        return x;
      }),
    ];
  }

  return [
    // Autenticacion
    r("POST", "/auth/login", () => ({ ...TOKENS, debe_cambiar_password: debeCambiar })),
    r("POST", "/auth/refresh", () => ({ ...TOKENS, debe_cambiar_password: debeCambiar })),
    r("POST", "/auth/logout", sinContenido),
    r("GET", "/auth/me", () => USUARIO_DEMO),
    r("POST", "/auth/change-password", () => {
      debeCambiar = false;
      return TOKENS;
    }),

    // Tablas DIAN
    r("GET", "/public/reference-tables/(?<tabla>[\\w-]+)", ({ params }) => REFERENCIAS[params.tabla] || []),

    // Empresa y panel
    r("GET", "/tenant/empresa", () => s.empresa),
    r("PATCH", "/tenant/empresa", ({ body }) => Object.assign(s.empresa, body)),
    r("GET", "/tenant/dashboard", () => {
      const aceptadas = s.facturas.filter((f) => f.estado === "aceptada");
      return {
        facturas_emitidas_mes: aceptadas.length,
        clientes_registrados: s.clientes.length,
        resolucion_configurada: Boolean(s.resolucion),
        facturacion_mes: { cantidad: aceptadas.length, total: aceptadas.reduce((t, f) => t + f.total, 0) },
        facturacion_mes_anterior: { cantidad: 3, total: 1_980_000 },
        productos_registrados: s.productos.length,
        tiene_facturas: aceptadas.length > 0,
        pasos_omitidos: [],
      };
    }),
    r("GET", "/tenant/dashboard/actividad", () => ({
      ultimos_documentos: [...s.facturas]
        .sort((a, b) => b.creado.localeCompare(a.creado))
        .slice(0, 5)
        .map((f) => ({ tipo: "factura", id: f.id, numero: f.numero_completo, fecha: f.fecha, tercero: f.cliente_nombre, total: f.total, estado: f.estado })),
      alertas: { rechazados: {}, en_validacion: {}, borradores: {}, recibidas_sin_evento: s.recibidas.filter((f) => f.estado === "sin_evento").length, resoluciones: [] },
    })),

    // Resoluciones
    r("GET", "/tenant/resolucion", () => s.resolucion || noEncontrado("Resolución")),
    r("PUT", "/tenant/resolucion", ({ body }) => {
      s.resolucion ??= { ...resolucionBase };
      Object.assign(s.resolucion, body, { estado_validacion: "validada", fecha_ultima_validacion: ahora() });
      s.resolucion.consecutivo_actual ??= s.resolucion.rango_minimo;
      return s.resolucion;
    }),
    r("POST", "/tenant/resolucion/validar", () => Object.assign(s.resolucion, { estado_validacion: "validada", fecha_ultima_validacion: ahora() })),
    r("GET", "/tenant/resolucion/cargar-alegra", () => ({
      resoluciones: [
        ...(resolucionVencida ? [{ numero_resolucion: "18764000001234", prefijo: "FE", rango_minimo: 1, rango_maximo: 5000, fecha_inicio: "2024-11-15", fecha_fin: "2026-11-15", technical_key: "fc8eac422eba16e22ffd8c6f94b3f40a6e38162c" }] : []),
        { numero_resolucion: "18764000009876", prefijo: "FEV", rango_minimo: 1, rango_maximo: 10000, fecha_inicio: hoy(), fecha_fin: "2028-12-31", technical_key: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678" },
      ],
    })),
    r("GET", "/tenant/resolucion-documento-soporte", () => s.resolucionSoporte),
    r("PUT", "/tenant/resolucion-documento-soporte", ({ body }) => Object.assign(s.resolucionSoporte, body, { estado_validacion: "validada" })),
    r("GET", "/tenant/resolucion-documento-soporte/cargar-alegra", () => ({
      resoluciones: [{ numero_resolucion: "18764000005678", prefijo: "DS", rango_minimo: 1, rango_maximo: 1000, fecha_inicio: "2026-01-15", fecha_fin: "2028-01-15" }],
    })),

    // Terceros y catalogo
    r("GET", "/tenant/clientes/consultar-dian", () => ({ name: "Distribuidora Andina de Alimentos S.A.S.", email: "facturas@andinaalimentos.example" })),
    r("GET", "/tenant/proveedores/consultar-dian", () => ({ name: "Molinos del Sabana S.A.S.", email: "ventas@molinossabana.example" })),
    ...crud("clientes", "clientes", "Cliente"),
    ...crud("proveedores", "proveedores", "Proveedor"),
    ...crud("empleados", "empleados", "Empleado"),
    ...crud("productos", "productos", "Producto"),

    // Facturas
    r("GET", "/tenant/facturas", () => [...s.facturas].reverse().map(itemFactura)),
    r("GET", `/tenant/facturas/${ID}`, ({ params }) => factura(params.id) || noEncontrado("Factura")),
    r("POST", "/tenant/facturas", ({ body }) => {
      const f = armarFactura(body || {});
      s.facturas.push(f);
      return { status: 201, body: f };
    }),
    r("PUT", `/tenant/facturas/${ID}`, ({ params, body }) => {
      const i = s.facturas.findIndex((f) => f.id === params.id);
      if (i < 0) return noEncontrado("Factura");
      s.facturas[i] = armarFactura(body || {}, s.facturas[i]);
      return s.facturas[i];
    }),
    r("POST", `/tenant/facturas/${ID}/enviar`, ({ params, body }) => {
      const i = s.facturas.findIndex((f) => f.id === params.id);
      if (i < 0) return noEncontrado("Factura");
      const pago = { forma_pago: body?.forma_pago ?? "1", metodo_pago: body?.metodo_pago ?? "10", fecha_vencimiento: body?.fecha_vencimiento ?? null };
      s.facturas[i] = aceptarFactura({ ...s.facturas[i], ...pago }, s.resolucion.consecutivo_actual++);
      return s.facturas[i];
    }),
    r("GET", `/tenant/facturas/${ID}/lineas-disponibles`, ({ params }) => {
      const f = factura(params.id);
      if (!f) return noEncontrado("Factura");
      return f.lineas.map((l) => {
        const acreditado = s.notasCredito
          .filter((n) => n.factura_id === f.id && n.estado === "aceptada")
          .flatMap((n) => n.lineas)
          .filter((nl) => nl.factura_linea_id === l.id)
          .reduce((t, nl) => t + nl.cantidad, 0);
        return { factura_linea_id: l.id, cantidad_disponible: l.cantidad - acreditado };
      });
    }),
    r("POST", `/tenant/facturas/${ID}/anular`, ({ params }) => {
      const f = factura(params.id);
      if (!f) return noEncontrado("Factura");
      const nota = aceptarNota(armarNota(f, { motivo_codigo: "2", lineas: f.lineas.map((l) => ({ factura_linea_id: l.id, cantidad: l.cantidad })) }), "NC", "nc");
      s.notasCredito.push(nota);
      f.estado = "anulada";
      return { status: 201, body: nota };
    }),

    // Notas
    ...rutasNota("notas-credito", "notasCredito", "NC", "nc"),
    ...rutasNota("notas-debito", "notasDebito", "ND", "nd"),

    // Nomina
    r("GET", "/tenant/nomina", () => s.nominas),
    r("GET", `/tenant/nomina/${ID}`, ({ params }) => s.nominas.find((n) => n.id === params.id) || noEncontrado("Nómina")),
    r("POST", "/tenant/nomina", ({ body }) => {
      const emp = s.empleados.find((e) => e.id === body.empleado_id) || s.empleados[0];
      const nomina = {
        ...body,
        id: nuevoId(),
        empleado_nombre: `${emp.primer_nombre} ${emp.primer_apellido}`,
        consecutivo: null,
        numero_completo: null,
        estado: "borrador",
        cune: null,
        razon_rechazo: null,
        notificaciones_dian: null,
        fecha_envio: null,
        fecha_respuesta: null,
        creado: ahora(),
      };
      s.nominas.push(nomina);
      return { status: 201, body: nomina };
    }),
    r("PUT", `/tenant/nomina/${ID}`, ({ params, body }) => {
      const n = s.nominas.find((x) => x.id === params.id);
      return n ? Object.assign(n, body) : noEncontrado("Nómina");
    }),
    r("POST", `/tenant/nomina/${ID}/enviar`, ({ params }) => {
      const n = s.nominas.find((x) => x.id === params.id);
      if (!n) return noEncontrado("Nómina");
      const consecutivo = ++s.consecutivos.nomina;
      return Object.assign(n, { consecutivo, numero_completo: `NE${consecutivo}`, estado: "aceptada", cune: codigoDemo(`NE${consecutivo}`), fecha_envio: ahora(), fecha_respuesta: ahora() });
    }),

    // Documento soporte
    r("GET", "/tenant/documentos-soporte", () =>
      s.soportes.map((d) => ({ id: d.id, proveedor_nombre: d.proveedor_nombre, fecha: d.fecha, numero_completo: d.numero_completo, estado: d.estado, total: d.total, cuds: d.cuds })),
    ),
    r("GET", `/tenant/documentos-soporte/${ID}`, ({ params }) => s.soportes.find((d) => d.id === params.id) || noEncontrado("Documento")),
    r("POST", "/tenant/documentos-soporte", ({ body }) => {
      const prov = s.proveedores.find((p) => p.id === body.proveedor_id) || s.proveedores[0];
      const lineas = (body.lineas || []).map((l) => {
        const prod = s.productos.find((p) => p.id === l.producto_id) || s.productos[4];
        const { valor_impuesto_excluido: _v, base_gravable_iva: _b, ...linea } = calcularLinea(nuevoId(), prod, Number(l.cantidad) || 1, l.precio_unitario ?? prod.precio);
        return linea;
      });
      const doc = {
        id: nuevoId(),
        proveedor_id: prov.id,
        proveedor_nombre: prov.nombre,
        fecha: body.fecha || hoy(),
        consecutivo: null,
        numero_completo: null,
        estado: "borrador",
        forma_pago: null,
        metodo_pago: null,
        cuds: null,
        qr_code_content: null,
        razon_rechazo: null,
        notificaciones_dian: null,
        fecha_envio: null,
        fecha_respuesta: null,
        creado: ahora(),
        lineas,
        ...totales(lineas),
      };
      s.soportes.push(doc);
      return { status: 201, body: doc };
    }),
    r("PUT", `/tenant/documentos-soporte/${ID}`, ({ params }) => s.soportes.find((d) => d.id === params.id) || noEncontrado("Documento")),
    r("POST", `/tenant/documentos-soporte/${ID}/enviar`, ({ params, body }) => {
      const d = s.soportes.find((x) => x.id === params.id);
      if (!d) return noEncontrado("Documento");
      const consecutivo = ++s.consecutivos.soporte;
      const cuds = codigoDemo(`DS${consecutivo}`);
      return Object.assign(d, { ...body, consecutivo, numero_completo: `DS${consecutivo}`, estado: "aceptado", cuds, qr_code_content: qrDian(cuds), fecha_envio: ahora(), fecha_respuesta: ahora() });
    }),

    // Facturas recibidas
    r("GET", "/tenant/facturas-recibidas", () => [...s.recibidas].sort((a, b) => b.fecha.localeCompare(a.fecha)).map(itemRecibida)),
    r("GET", "/tenant/facturas-recibidas/consulta", ({ query }) => ({
      cufe: query.get("cufe"),
      numero: "PL-3307",
      proveedor_nombre: "Panificadora La Leña S.A.S.",
      proveedor_nit: "900777111",
      fecha: "2026-12-03",
      fecha_vencimiento: "2027-01-02",
      forma_pago: "2",
      forma_pago_label: "Crédito",
      total: 874_650,
      puede_registrar: true,
      motivo_bloqueo: null,
    })),
    r("GET", `/tenant/facturas-recibidas/${ID}`, ({ params }) => {
      const f = s.recibidas.find((x) => x.id === params.id);
      return f ? detalleRecibida(f) : noEncontrado("Factura recibida");
    }),
    r("POST", "/tenant/facturas-recibidas", ({ body }) => {
      const f = {
        id: nuevoId(),
        cufe: body.cufe,
        numero: "PL-3307",
        proveedor_nombre: "Panificadora La Leña S.A.S.",
        proveedor_nit: "900777111",
        fecha: "2026-12-03",
        fecha_vencimiento: "2027-01-02",
        forma_pago_label: "Crédito",
        total: 874_650,
        estado: "sin_evento",
        ultimo_evento_rechazado: false,
        observaciones: null,
        creado: ahora(),
        eventos: [],
      };
      s.recibidas.push(f);
      return { status: 201, body: detalleRecibida(f) };
    }),
    r("POST", `/tenant/facturas-recibidas/${ID}/eventos`, ({ params, body }) => {
      const f = s.recibidas.find((x) => x.id === params.id);
      if (!f) return noEncontrado("Factura recibida");
      aplicarEvento(f, body || {});
      return detalleRecibida(f);
    }),
    r("POST", "/tenant/facturas-recibidas/eventos-masivos/validar", ({ body }) => {
      const facturas = candidatasEvento(body);
      return {
        cantidad: facturas.length,
        facturas: facturas.map((f) => ({ id: f.id, numero: f.numero, proveedor_nombre: f.proveedor_nombre, proveedor_nit: f.proveedor_nit, fecha: f.fecha, total: f.total })),
        maximo: 200,
        documentos_necesarios: facturas.filter((f) => f.eventos.length === 0).length,
        documentos_disponibles: s.empresa.suscripcion.max_documentos - s.empresa.suscripcion.documentos_usados,
        bloqueo: null,
      };
    }),
    r("POST", "/tenant/facturas-recibidas/eventos-masivos/emitir", ({ body }) =>
      (body.factura_ids || []).map((id) => {
        const f = s.recibidas.find((x) => x.id === id);
        aplicarEvento(f, body);
        return { factura_id: f.id, numero: f.numero, proveedor_nombre: f.proveedor_nombre, resultado: "aceptado", mensaje: null };
      }),
    ),
  ];
}
