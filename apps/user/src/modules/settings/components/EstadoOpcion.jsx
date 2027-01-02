/** Etiqueta de una opción que se prende y se apaga. `textos`: [prendida, apagada]. */
export default function EstadoOpcion({ activa, textos }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${activa ? "bg-brand-50 text-brand-600" : "bg-neutralCustom-100 text-neutralCustom-600"}`}>
      {activa ? textos[0] : textos[1]}
    </span>
  );
}
