import { Button, ConfirmPopover, FormAlert } from "@ingefact/ui";

/** `validar` responde si se puede seguir; los errores quedan junto a cada campo. */
export default function AccionesCompra({ accion, error, validar, onGuardar, onConfirmar, onCancelar, aviso }) {
  const ocupado = accion !== null;
  return (
    <div className="space-y-3">
      <FormAlert>{error ?? aviso}</FormAlert>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
        <Button variant="ghost" onClick={onCancelar} disabled={ocupado}>
          Cancelar
        </Button>
        <Button onClick={onGuardar} loading={accion === "guardar"} disabled={ocupado}>
          Guardar borrador
        </Button>
        <ConfirmPopover
          message="La mercancía entra al inventario. Después no podrás editar la compra, solo anularla."
          confirmLabel="Confirmar"
          confirmVariant="primary"
          onConfirm={onConfirmar}
        >
          {({ ask }) => (
            <Button variant="primary" className="w-full" onClick={(e) => validar() && ask(e)} loading={accion === "confirmar"} disabled={ocupado}>
              Confirmar compra
            </Button>
          )}
        </ConfirmPopover>
      </div>
    </div>
  );
}
