import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import PrimerosPasos from "./PrimerosPasos";
import { pasosConfiguracion } from "../dashboardResumen";

const KPIS = { resolucion_configurada: false, clientes_registrados: 0, productos_registrados: 0, tiene_facturas: false };
const noop = () => {};

const render = (empresa, kpis) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <PrimerosPasos
        pasos={pasosConfiguracion(empresa, kpis)}
        guardando={null}
        error={null}
        onOmitir={noop}
        onOmitirVarios={noop}
        onRestaurar={noop}
      />
    </MemoryRouter>,
  );

const contar = (html, texto) => html.split(texto).length - 1;

describe("PrimerosPasos", () => {
  it("empresa nueva: Omitir en los 4 pasos de facturación, no en la habilitación", () => {
    const html = render(null, KPIS);
    expect(contar(html, ">Omitir<")).toBe(4);
    expect(html).toContain("Obligatorio");
    expect(html).toContain("Omitir facturación");
    expect(html).toContain("0 de 5 pasos");
  });

  it("pasos omitidos muestran Deshacer y cuentan en el progreso", () => {
    const html = render(null, { ...KPIS, pasos_omitidos: ["resolucion", "cliente"] });
    expect(contar(html, ">Deshacer<")).toBe(2);
    expect(html).toContain("2 de 5 pasos · 2 omitidos");
    expect(html).toContain("(omitido)");
  });

  it("solo aceptación con habilitación lista: oculta el checklist y deja revisar lo omitido", () => {
    const html = render({ id_alegra: "abc" }, { ...KPIS, pasos_omitidos: ["resolucion", "cliente", "producto", "factura"] });
    expect(html).not.toContain("<ol");
    expect(html).toContain("Omitiste 4 pasos");
    expect(html).toContain("Revisar pasos");
  });

  it("todo hecho sin omitir no muestra nada", () => {
    const html = render(
      { id_alegra: "abc" },
      { resolucion_configurada: true, clientes_registrados: 1, productos_registrados: 1, tiene_facturas: true },
    );
    expect(html).toBe("");
  });
});
