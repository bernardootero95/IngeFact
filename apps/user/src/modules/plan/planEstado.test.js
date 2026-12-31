import { beforeEach, describe, expect, it } from "vitest";
import {
  ESTADO_PLAN,
  alertasPorVencer,
  avisosDePlan,
  todoVencido,
  textoDocumentos,
  textoVencimiento,
  tituloPorVencer,
  avisoPendiente,
  enlaceCompraPaquete,
  estadoPlanDe,
  formatoFecha,
  marcarAvisoVisto,
  tieneArchivosDian,
} from "./planEstado";

describe("estadoPlanDe", () => {
  it("lee el estado que calcula la API", () => {
    expect(estadoPlanDe({ suscripcion: { estado_plan: "vencido" } })).toBe(ESTADO_PLAN.VENCIDO);
  });

  it("sin suscripcion es sin_plan", () => {
    expect(estadoPlanDe({ suscripcion: null })).toBe(ESTADO_PLAN.SIN_PLAN);
    expect(estadoPlanDe(null)).toBe(ESTADO_PLAN.SIN_PLAN);
  });
});

describe("enlaceCompraPaquete", () => {
  it("abre WhatsApp con la empresa en el mensaje", () => {
    const url = enlaceCompraPaquete({ razon_social: "Demo SAS", numero_identificacion: "900123456" });
    expect(url.startsWith("https://wa.me/573046402211?text=")).toBe(true);
    expect(decodeURIComponent(url)).toContain("Demo SAS (NIT 900123456)");
  });
});

describe("formatoFecha", () => {
  it("convierte ISO a dd/mm/aaaa sin corrimiento de zona", () => {
    expect(formatoFecha("2026-10-06")).toBe("06/10/2026");
    expect(formatoFecha(null)).toBe("");
  });
});

describe("aviso por ingreso", () => {
  let storage;
  beforeEach(() => {
    const datos = new Map();
    storage = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
  });

  it("sale una vez por sesion y estado", () => {
    expect(avisoPendiente("e1", "sin_cupo", storage)).toBe(true);
    marcarAvisoVisto("e1", "sin_cupo", storage);
    expect(avisoPendiente("e1", "sin_cupo", storage)).toBe(false);
    expect(avisoPendiente("e1", "vencido", storage)).toBe(true);
  });

  it("sin storage disponible el aviso sale siempre", () => {
    expect(avisoPendiente("e1", "sin_cupo", undefined)).toBe(true);
    expect(() => marcarAvisoVisto("e1", "sin_cupo", undefined)).not.toThrow();
  });
});

describe("alertasPorVencer", () => {
  const empresa = (s) => ({ suscripcion: { estado_plan: "vigente", max_documentos: 100, documentos_usados: 10, dias_para_vencer: 90, fecha_fin: "2027-01-31", ...s } });

  it("nada que avisar con plan holgado", () => {
    expect(alertasPorVencer(empresa())).toBeNull();
  });

  it("avisa la fecha a 30 dias o menos", () => {
    expect(alertasPorVencer(empresa({ dias_para_vencer: 31 }))).toBeNull();
    expect(alertasPorVencer(empresa({ dias_para_vencer: 30 })).fecha).toEqual({ dias: 30, fechaFin: "2027-01-31" });
  });

  it("avisa los documentos con el 10 % o menos", () => {
    expect(alertasPorVencer(empresa({ documentos_usados: 89 }))).toBeNull();
    expect(alertasPorVencer(empresa({ documentos_usados: 90 })).documentos).toEqual({ restantes: 10, max: 100 });
  });

  it("en paquetes chicos avisa con el ultimo documento", () => {
    expect(alertasPorVencer(empresa({ max_documentos: 5, documentos_usados: 4 })).documentos.restantes).toBe(1);
  });

  it("no aplica sin cupo ni vencido", () => {
    expect(alertasPorVencer(empresa({ estado_plan: "sin_cupo", documentos_usados: 100 }))).toBeNull();
    expect(alertasPorVencer(empresa({ estado_plan: "vencido", dias_para_vencer: -3 }))).toBeNull();
  });

  it("textos", () => {
    expect(textoVencimiento({ dias: 0, fechaFin: "2026-11-23" })).toBe("Tu plan vence hoy (23/11/2026).");
    expect(textoVencimiento({ dias: 12, fechaFin: "2026-12-05" })).toBe("Tu plan vence en 12 días, el 05/12/2026.");
    expect(textoDocumentos({ restantes: 1, max: 10 })).toBe("Te queda 1 documento de 10 en tu paquete.");
    expect(tituloPorVencer({ fecha: {}, documentos: {} })).toBe("Tu plan está por terminar");
  });
});

describe("tieneArchivosDian", () => {
  it("solo los documentos con codigo DIAN tienen PDF y XML", () => {
    expect(tieneArchivosDian({ cufe: "abc" })).toBe(true);
    expect(tieneArchivosDian({ cune: "abc" })).toBe(true);
    expect(tieneArchivosDian({ cufe: null })).toBe(false);
  });
});

describe("paquetes de la empresa", () => {
  const documentos = (extra) => ({
    estado_plan: "vigente", max_documentos: 100, documentos_usados: 10, dias_para_vencer: 90, fecha_fin: "2027-06-30", ...extra,
  });
  const caja = (extra) => ({ ...documentos(), max_documentos: 600, bolsas_disponibles: 0, mes_renueva: "2027-02-15", ...extra });
  const empresa = (suscripcion, punto_venta) => ({
    id: "e1", razon_social: "Demo SAS", numero_identificacion: "900123456", suscripcion, punto_venta,
  });

  it("la app se cierra solo si vencieron todos", () => {
    const vencido = { estado_plan: "vencido", dias_para_vencer: -1 };
    expect(todoVencido(empresa(null, null))).toBe(false);
    expect(todoVencido(empresa(documentos(vencido), null))).toBe(true);
    expect(todoVencido(empresa(documentos(vencido), caja()))).toBe(false);
    expect(todoVencido(empresa(null, caja(vencido)))).toBe(true);
  });

  it("sin nada que decir no hay avisos", () => {
    expect(avisosDePlan(null)).toEqual([]);
    expect(avisosDePlan(empresa(documentos(), caja()))).toEqual([]);
  });

  it("un paquete vencido con el otro activo se avisa sin cerrar la app", () => {
    const [aviso] = avisosDePlan(empresa(documentos({ estado_plan: "vencido" }), caja()));
    expect(aviso).toMatchObject({ id: "documentos:vencido", tono: "danger", accion: "Renovar paquete" });
    expect(aviso.textos[0]).toContain("Punto de venta sigue funcionando");
  });

  it("Punto de venta avisa desde el 80 % del mes y ofrece más documentos", () => {
    expect(avisosDePlan(empresa(null, caja({ documentos_usados: 479 })))).toEqual([]);
    const [aviso] = avisosDePlan(empresa(null, caja({ documentos_usados: 480 })));
    expect(aviso).toMatchObject({ id: "punto_venta:por_vencer", accion: "Comprar documentos" });
    expect(aviso.titulo).toBe("Punto de venta: te quedan pocos documentos");
    expect(aviso.textos).toEqual(["Te quedan 120 documentos de 600 para vender este mes."]);
    expect(decodeURIComponent(aviso.enlace)).toContain("más documentos para mi Punto de venta");
  });

  it("cuenta las bolsas aparte del cupo del mes", () => {
    const textos = (extra) => avisosDePlan(empresa(null, caja({ bolsas_disponibles: 500, ...extra })))[0].textos[0];
    expect(textos({ documentos_usados: 590 })).toContain("Además tienes 500 documentos en bolsas");
    expect(textos({ documentos_usados: 650, bolsas_disponibles: 450 })).toContain("usando tus bolsas: te quedan 450");
  });

  it("sin cupo dice cuándo se renueva, si el plan alcanza", () => {
    const texto = (extra) => avisosDePlan(empresa(null, caja({ estado_plan: "sin_cupo", ...extra })))[0].textos[0];
    expect(texto()).toContain("se renueve el 15/02/2027");
    expect(texto({ mes_renueva: null })).not.toContain("se renueve");
  });

  it("los dos paquetes pueden avisar a la vez", () => {
    const ids = avisosDePlan(empresa(documentos({ estado_plan: "sin_cupo" }), caja({ dias_para_vencer: 5 }))).map((a) => a.id);
    expect(ids).toEqual(["documentos:sin_cupo", "punto_venta:por_vencer"]);
  });
});
