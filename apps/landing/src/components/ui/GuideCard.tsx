import Link from "next/link";
import type { Guide } from "@/data/guides";

export function GuideCard({ slug, icon: Icon, title, description, video }: Guide) {
  return (
    <Link
      href={`/instructivos/${slug}`}
      className="flex flex-col gap-3 rounded-brand-lg border border-neutralCustom-100 bg-white p-5 transition-colors hover:border-brand-400"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-brand-md bg-brand-50">
          <Icon className="h-5 w-5 text-brand-600" />
        </div>
        {video && (
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-[12px] font-semibold text-brand-700">
            <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3 w-3 fill-current">
              <path d="M4 2.5v11l9-5.5z" />
            </svg>
            Video · {video.duracion}
          </span>
        )}
      </div>
      <h3 className="text-[15px] font-bold text-neutralCustom-800">{title}</h3>
      <p className="text-[13px] leading-relaxed text-neutralCustom-500">{description}</p>
      <span className="text-[13px] font-semibold text-brand-600">
        {video ? "Ver guía y video" : "Leer guía"} <span aria-hidden="true">→</span>
      </span>
    </Link>
  );
}
