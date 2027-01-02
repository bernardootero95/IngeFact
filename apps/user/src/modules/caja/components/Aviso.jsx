const TONOS = {
  warning: "bg-amber-50 border-amber-300 text-amber-900",
  danger: "bg-red-50 border-fiscal-danger text-fiscal-danger",
};

export default function Aviso({ tono = "warning", children, accion }) {
  return (
    <div className={`print:hidden flex flex-wrap items-center justify-between gap-3 p-3 border rounded-brand-md text-sm ${TONOS[tono]}`}>
      <p className="min-w-0">{children}</p>
      {accion}
    </div>
  );
}
