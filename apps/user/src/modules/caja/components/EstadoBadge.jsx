export default function EstadoBadge({ estado }) {
  return <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${estado.classes}`}>{estado.label}</span>;
}
