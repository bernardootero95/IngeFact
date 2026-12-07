interface GuideVideoProps {
  slug: string;
  title: string;
  duracion: string;
}

/**
 * Video del instructivo (tools/videos-instructivos). Sin autoplay ni
 * precarga: se baja solo si la persona le da play. El contenedor reserva el
 * 16:9 para que la pagina no salte al cargar el poster. Los subtitulos van
 * quemados en el video y los mismos pasos estan en texto debajo.
 */
export function GuideVideo({ slug, title, duracion }: GuideVideoProps) {
  const base = `/videos/instructivos/${slug}`;
  return (
    <figure className="mb-12">
      <div className="aspect-video overflow-hidden rounded-brand-lg border border-neutralCustom-100 bg-neutralCustom-50 shadow-sm">
        <video
          className="h-full w-full"
          controls
          preload="none"
          playsInline
          poster={`${base}.jpg`}
          aria-label={`Video: ${title}`}
        >
          <source src={`${base}.mp4`} type="video/mp4" />
          Tu navegador no puede reproducir este video. Sigue los pasos escritos debajo.
        </video>
      </div>
      <figcaption className="mt-3 text-[13px] text-neutralCustom-500">
        Video de {duracion} sin sonido, con cada paso explicado en pantalla. Abajo tienes los mismos pasos en texto.
      </figcaption>
    </figure>
  );
}
