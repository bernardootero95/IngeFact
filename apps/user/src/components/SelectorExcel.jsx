import { useId, useRef, useState } from "react";
import { Button, FieldError, fieldA11y } from "@ingefact/ui";

const TIPOS_MIME = {
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".zip": "application/zip,application/x-zip-compressed",
};
const SOLO_EXCEL = [".xlsx"];

/**
 * Zona para elegir un archivo de Excel: se puede arrastrar el archivo o usar
 * el botón (alternativa sin arrastre, WCAG 2.5.7). `extensiones` suma otros
 * formatos en los que puede venir el Excel, p. ej. ".zip".
 */
export default function SelectorExcel({
  onArchivo,
  error,
  ocupado,
  titulo,
  etiqueta,
  textoOcupado,
  maxMb,
  extensiones = SOLO_EXCEL,
}) {
  const inputId = useId();
  const inputRef = useRef(null);
  const [arrastrando, setArrastrando] = useState(false);

  const elegir = (file) => {
    if (file && !ocupado) onArchivo(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setArrastrando(false);
    elegir(e.dataTransfer.files?.[0]);
  };

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!ocupado) setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center gap-3 px-6 py-10 text-center border-2 border-dashed rounded-brand-lg transition-colors duration-150 ${
          arrastrando
            ? "border-brand-400 bg-brand-50"
            : error
              ? "border-fiscal-danger bg-red-50"
              : "border-neutralCustom-200 bg-neutralCustom-50"
        }`}
      >
        <svg className="w-10 h-10 text-brand-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
          />
        </svg>
        <div>
          <p className="text-sm font-medium text-neutralCustom-800">{titulo}</p>
          <p className="text-xs text-neutralCustom-500">Archivo {extensiones.join(" o ")} de máximo {maxMb} MB</p>
        </div>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={extensiones.flatMap((ext) => [ext, TIPOS_MIME[ext]]).join(",")}
          onChange={(e) => {
            elegir(e.target.files?.[0]);
            e.target.value = "";
          }}
          className="sr-only"
          aria-label={etiqueta}
          {...fieldA11y(inputId, error)}
        />
        <Button onClick={() => inputRef.current?.click()} loading={ocupado}>
          Elegir archivo
        </Button>
        {ocupado && (
          <p role="status" className="text-xs text-neutralCustom-500">
            {textoOcupado}
          </p>
        )}
      </div>
      <FieldError fieldId={inputId}>{error}</FieldError>
    </div>
  );
}
