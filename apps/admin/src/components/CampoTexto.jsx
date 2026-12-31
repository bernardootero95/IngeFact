import { FieldError, fieldA11y } from "@ingefact/ui";

/** Campo con etiqueta, ayuda y error. `multilinea` lo vuelve un área de texto. */
export default function CampoTexto({
  id,
  etiqueta,
  error,
  ayuda,
  valor,
  onChange,
  multilinea = false,
  type = "text",
  className = "",
  ...resto
}) {
  const Control = multilinea ? "textarea" : "input";
  const a11y = fieldA11y(id, error);
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-neutralCustom-700">
        {etiqueta}
      </label>
      <Control
        id={id}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className={`field w-full ${error ? "border-fiscal-danger field-invalid" : ""}`}
        {...(!multilinea && { type })}
        {...(type === "number" && { inputMode: "numeric" })}
        {...a11y}
        aria-describedby={a11y["aria-describedby"] ?? (ayuda ? `${id}-ayuda` : undefined)}
        {...resto}
      />
      {error ? (
        <FieldError fieldId={id}>{error}</FieldError>
      ) : (
        ayuda && (
          <p id={`${id}-ayuda`} className="mt-1 text-xs text-neutralCustom-500">
            {ayuda}
          </p>
        )
      )}
    </div>
  );
}
