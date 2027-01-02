// Ancho imprimible de cada rollo: el papel de 80 mm imprime unos 72.
const ANCHO_IMPRESO = { 80: "72mm", 58: "48mm" };

/** El rollo. El tamaño de página lo pone la impresora; aquí solo se quitan los márgenes del navegador. */
export function Papel({ ancho, children }) {
  return (
    <div className="bg-white font-mono text-[11px] leading-snug text-black" style={{ width: ANCHO_IMPRESO[ancho] ?? ANCHO_IMPRESO[80] }}>
      <style>{"@page { margin: 0 }"}</style>
      {children}
    </div>
  );
}

export const Separador = () => <div className="my-1.5 border-t border-dashed border-black" />;

export function Fila({ izquierda, derecha, fuerte }) {
  return (
    <div className={`flex justify-between gap-2 ${fuerte ? "text-[13px] font-bold" : ""}`}>
      <span className="min-w-0 break-words">{izquierda}</span>
      <span className="tabular-nums whitespace-nowrap">{derecha}</span>
    </div>
  );
}

const REGIMEN = { 48: "Responsable de IVA", 49: "No responsable de IVA" };

export function EncabezadoEmpresa({ empresa, logo }) {
  const comercial = empresa.nombre_comercial?.trim();
  const ciudad = [empresa.municipio, empresa.departamento].filter(Boolean).join(", ");
  return (
    <div className="text-center">
      {logo && <img src={logo} alt="" className="mx-auto mb-1 max-h-16 max-w-[60%] object-contain grayscale" />}
      <p className="text-[13px] font-bold">{comercial || empresa.razon_social}</p>
      {comercial && comercial !== empresa.razon_social && <p>{empresa.razon_social}</p>}
      <p>NIT {empresa.numero_identificacion}-{empresa.digito_verificacion}</p>
      {REGIMEN[empresa.regimen_fiscal] && <p>{REGIMEN[empresa.regimen_fiscal]}</p>}
      {empresa.direccion && <p>{empresa.direccion}</p>}
      {ciudad && <p>{ciudad}</p>}
      {empresa.telefono && <p>Tel. {empresa.telefono}</p>}
    </div>
  );
}
