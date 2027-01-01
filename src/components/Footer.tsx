import { formatRelativeUpdate } from "@/lib/format";
import { ArrowUpIcon } from "./Icons";

interface FooterProps {
  lastUpdated: string;
  now: Date;
  totalArticles: number;
  sources: Array<{ value: string; count: number }>;
}

/** Pie de edición de vidrio con fuentes, recuento y atajo para volver arriba. */
export default function Footer({ lastUpdated, now, totalArticles, sources }: FooterProps) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.trim() ?? "";
  const updatedLabel = formatRelativeUpdate(lastUpdated, now);

  return (
    <footer className="site-footer glass reveal">
      <div className="grid gap-9 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-5">
          <p className="foot-brand">
            The Daily <em>Breach</em>
            <span>.</span>
          </p>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
            Portada editorial de ciberseguridad en español. Ingesta automática de fuentes internacionales y españolas
            cada 2 horas, con resúmenes y clasificación asistidos por inteligencia artificial.
          </p>
        </div>

        <div className="lg:col-span-4">
          <p className="foot-title">Fuentes de esta edición</p>
          <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm text-ink-soft sm:grid-cols-2">
            {sources.map((source) => (
              <li key={source.value} className="flex items-baseline justify-between gap-3">
                <span>{source.value}</span>
                <span className="font-mono text-[0.68rem] text-muted">{source.count}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-3">
          <p className="foot-title">Esta edición</p>
          <ul className="mt-3 space-y-1.5 text-sm text-ink-soft">
            <li>{totalArticles} noticias en portada</li>
            <li>{updatedLabel}</li>
            <li>Horarios en tu zona local</li>
            <li>Actualización automática cada 2 horas</li>
            <li>
              <a
                href={`${basePath}/mapa/`}
                className="font-medium text-accent underline decoration-accent/40 underline-offset-2 transition-colors hover:text-accent-strong"
              >
                Mapa mundial por país
              </a>
            </li>
          </ul>
          <a
            href="#inicio"
            className="mt-5 inline-flex items-center gap-1.5 text-[0.7rem] font-bold uppercase tracking-[0.12em] text-accent transition-colors hover:text-accent-strong"
          >
            <ArrowUpIcon className="h-3.5 w-3.5" />
            Volver arriba
          </a>
        </div>
      </div>

      <div className="foot-divider flex flex-col gap-2 text-xs leading-relaxed text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>
          © {now.getFullYear()} The Daily Breach · Un proyecto de{" "}
          <a
            href="https://github.com/0x3rq"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-ink-soft underline decoration-rule-strong underline-offset-2 transition-colors hover:text-accent"
          >
            0x3rq
          </a>
        </p>
        <p>Los titulares y enlaces pertenecen a sus respectivos medios originales.</p>
      </div>
    </footer>
  );
}
