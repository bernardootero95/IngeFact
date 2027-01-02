import { Button } from "@ingefact/ui";

export function ErrorDeCarga({ children, onReintentar }) {
  return (
    <div className="p-12 text-center">
      <p role="alert" className="text-sm text-fiscal-danger mb-3">
        {children}
      </p>
      <Button onClick={onReintentar} variant="danger">
        Reintentar
      </Button>
    </div>
  );
}

export function AvisoSoloLectura({ children }) {
  return (
    <p className="mb-4 p-3 bg-amber-50 border border-amber-300 text-amber-700 text-sm rounded-brand-md">
      {children ?? (
        <>
          Tu plan de Punto de venta venció. Puedes consultar tu inventario y tus facturas lo siguen descontando, pero
          para registrar compras o ajustes debes renovarlo.
        </>
      )}
    </p>
  );
}
