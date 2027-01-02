import { resolveMeAfecta, resolveSeverity, SEVERITY_META } from "@/lib/constants";
import { getArticleSources } from "@/lib/coverage";
import { countryFlag, formatDateTime, joinClasses } from "@/lib/format";
import type { NewsArticle } from "@/types/news";
import CategoryIcon from "./CategoryIcon";
import { ArrowUpRightIcon, ChevronRightIcon, PinIcon, ShieldIcon } from "./Icons";
import SeverityBadge from "./SeverityBadge";

export type ArticleCardVariant = "lead" | "secondary" | "grid";

interface ArticleCardProps {
  article: NewsArticle;
  variant: ArticleCardVariant;
  /** "UTC" antes de hidratar para que el HTML estático sea determinista. */
  timeZone?: string;
  /** Resalta la noticia cuando se llega desde un enlace `?noticia=<id>` (widget). */
  focused?: boolean;
}

interface MetaProps {
  article: NewsArticle;
  timeZone?: string;
  large?: boolean;
}

const AFFECT_GRADIENT: Record<string, string> = {
  critico: "g-red",
  importante: "g-orange",
  normal: "g-blue",
  informativo: "g-green",
};

function Meta({ article, timeZone, large = false }: MetaProps) {
  return (
    <div
      className={joinClasses(
        "flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-muted",
        large ? "text-[0.8rem]" : "text-[0.71rem]",
      )}
    >
      <span className="font-semibold text-ink-soft">{article.fuente}</span>
      <span aria-hidden="true" className="h-[3px] w-[3px] shrink-0 rounded-full bg-muted/70" />
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden="true" className="text-[0.95em] leading-none">
          {countryFlag(article.pais.codigo)}
        </span>
        <span>{article.pais.nombre}</span>
      </span>
      <span aria-hidden="true" className="h-[3px] w-[3px] shrink-0 rounded-full bg-muted/70" />
      <time dateTime={article.fecha_publicacion}>{formatDateTime(article.fecha_publicacion, timeZone)}</time>
    </div>
  );
}

function CveList({ cves, limit }: { cves: string[]; limit?: number }) {
  if (cves.length === 0) return null;
  const shown = typeof limit === "number" ? cves.slice(0, limit) : cves;
  const hidden = cves.length - shown.length;

  return (
    <ul aria-label="Vulnerabilidades CVE citadas" className="flex flex-wrap gap-1.5">
      {shown.map((cve) => (
        <li key={cve}>
          <span className="cve-chip">{cve}</span>
        </li>
      ))}
      {hidden > 0 && (
        <li>
          <span className="inline-flex rounded-lg border border-transparent px-1 py-0.5 font-mono text-[0.63rem] text-muted">
            +{hidden}
          </span>
        </li>
      )}
    </ul>
  );
}

function MeAfectaBlock({ article, variant }: { article: NewsArticle; variant: ArticleCardVariant }) {
  const severity = resolveSeverity(article);
  const meta = SEVERITY_META[severity];
  const gradient = AFFECT_GRADIENT[meta.slug] ?? "g-blue";
  return (
    <div
      className={joinClasses(
        "me-afecta",
        `me-afecta--${meta.slug}`,
        variant === "lead" ? "mt-5 px-4 py-3" : "mt-3.5 px-3 py-2.5",
      )}
    >
      <span className={joinClasses("icon icon-sm", gradient)} aria-hidden="true">
        <ShieldIcon className="ic ic-sm" />
      </span>
      <div className="min-w-0">
        <p className={joinClasses("kicker me-afecta-label", variant === "lead" ? "text-[0.66rem]" : "text-[0.6rem]")}>
          ¿Me afecta?
        </p>
        <p
          className={joinClasses(
            "mt-1 text-ink-soft",
            variant === "lead" ? "text-[0.96rem] leading-[1.55]" : "text-[0.8rem] leading-[1.5]",
          )}
        >
          {resolveMeAfecta(article)}
        </p>
      </div>
    </div>
  );
}

function CoverageDetails({ article }: { article: NewsArticle }) {
  const sources = getArticleSources(article);
  if (sources.length <= 1) return null;
  const others = sources.slice(1);

  return (
    <details className="original-details coverage-details group mt-3">
      <summary className="detail-summary">
        <ChevronRightIcon className="h-3 w-3 shrink-0 transition-transform duration-150 group-open:rotate-90" />
        Cobertura en {sources.length} medios
      </summary>
      <ul className="mt-2.5 space-y-2 border-l-2 border-white/15 pl-3">
        {others.map((source) => (
          <li key={source.url} className="text-[0.78rem] leading-snug">
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-ink-soft underline-offset-2 transition-colors hover:text-accent hover:underline"
            >
              {source.medio}
              <ArrowUpRightIcon className="h-3 w-3 shrink-0" />
            </a>
            {source.titular_original && (
              <span className="mt-0.5 block text-[0.7rem] leading-snug text-muted">{source.titular_original}</span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

function OriginalHeadline({ article, variant }: { article: NewsArticle; variant: ArticleCardVariant }) {
  return (
    <details className="original-details group mt-3">
      <summary className="detail-summary">
        <ChevronRightIcon className="h-3 w-3 shrink-0 transition-transform duration-150 group-open:rotate-90" />
        Titular original
      </summary>
      <div className="mt-2.5 border-l-2 border-accent/60 pl-3">
        <p
          lang="en"
          className={joinClasses(
            "italic leading-snug text-ink-soft",
            variant === "lead" ? "text-[1.02rem]" : "text-[0.94rem]",
          )}
        >
          {article.titulo_original}
        </p>
        {variant === "lead" && (
          <p className="mt-1.5 text-[0.68rem] not-italic text-muted">
            Publicado originalmente por {article.fuente}
          </p>
        )}
      </div>
    </details>
  );
}

/**
 * Tarjeta editorial de noticia en tres variantes de vidrio líquido:
 * - lead: noticia principal de portada.
 * - secondary: columna lateral de destacadas.
 * - grid: cuadrícula de noticias.
 */
export default function ArticleCard({ article, variant, timeZone, focused = false }: ArticleCardProps) {
  const headingId = `article-${article.id}-title`;
  const articleId = `noticia-${article.id}`;
  const focusedClass = focused ? "article-focused" : undefined;
  const severity = resolveSeverity(article);

  if (variant === "lead") {
    return (
      <article
        id={articleId}
        aria-labelledby={headingId}
        className={joinClasses("glass lead-card", focusedClass)}
      >
        <div className="glare" aria-hidden="true" />
        <div className="top">
          <div className="top-left">
            <CategoryIcon categoria={article.categoria} size="lg" severity={severity} />
            <div className="min-w-0">
              <span className="cat mb-0.5 block">{article.categoria}</span>
              <span className="loc">
                <PinIcon className="ic h-3.5 w-3.5" />
                {article.pais.nombre}
              </span>
            </div>
          </div>
          <SeverityBadge severity={severity} />
        </div>

        <h2 id={headingId} className="lead-title">
          <a
            href={article.url_original}
            target="_blank"
            rel="noopener noreferrer"
            className="headline-link"
          >
            {article.titulo_es}
          </a>
        </h2>

        <p className="lead-summary">{article.resumen_es}</p>

        <MeAfectaBlock article={article} variant="lead" />

        {article.cve.length > 0 && (
          <div className="mt-4">
            <CveList cves={article.cve} />
          </div>
        )}

        <CoverageDetails article={article} />

        <div className="lead-foot">
          <Meta article={article} timeZone={timeZone} large />
          <a
            href={article.url_original}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary"
          >
            Leer en {article.fuente}
            <ArrowUpRightIcon className="ic" />
          </a>
        </div>

        <OriginalHeadline article={article} variant="lead" />
      </article>
    );
  }

  if (variant === "secondary") {
    return (
      <article id={articleId} aria-labelledby={headingId} className={joinClasses("glass side-card", focusedClass)}>
        <div className="top">
          <div className="top-left">
            <CategoryIcon categoria={article.categoria} severity={severity} />
            <div className="min-w-0">
              <span className="cat mb-0.5 block">{article.categoria}</span>
              <span className="loc">
                <PinIcon className="ic h-3.5 w-3.5" />
                {article.pais.nombre}
              </span>
            </div>
          </div>
          <SeverityBadge severity={severity} size="sm" />
        </div>

        <h3 id={headingId}>
          <a
            href={article.url_original}
            target="_blank"
            rel="noopener noreferrer"
            className="headline-link"
          >
            {article.titulo_es}
          </a>
        </h3>

        <p className="line-clamp-3">{article.resumen_es}</p>

        <MeAfectaBlock article={article} variant="secondary" />

        <div className="mt-3">
          <Meta article={article} timeZone={timeZone} />
        </div>

        {article.cve.length > 0 && (
          <div className="mt-2.5">
            <CveList cves={article.cve} limit={2} />
          </div>
        )}

        <CoverageDetails article={article} />

        <OriginalHeadline article={article} variant="secondary" />
      </article>
    );
  }

  return (
    <article
      id={articleId}
      aria-labelledby={headingId}
      className={joinClasses("glass card", focusedClass)}
    >
      <div className="top">
        <div className="top-left">
          <CategoryIcon categoria={article.categoria} severity={severity} />
          <div className="min-w-0">
            <span className="cat mb-0.5 block">{article.categoria}</span>
            <span className="loc">
              <PinIcon className="ic h-3.5 w-3.5" />
              {article.pais.nombre}
            </span>
          </div>
        </div>
        <SeverityBadge severity={severity} size="sm" />
      </div>

      <h3 id={headingId}>
        <a
          href={article.url_original}
          target="_blank"
          rel="noopener noreferrer"
          className="headline-link"
        >
          {article.titulo_es}
        </a>
      </h3>

      <p className="line-clamp-4">{article.resumen_es}</p>

      <MeAfectaBlock article={article} variant="grid" />

      <CoverageDetails article={article} />

      <div className="flex-1" aria-hidden="true" />

      <div className="mt-5 border-t border-rule pt-3.5">
        <Meta article={article} timeZone={timeZone} />
        {article.cve.length > 0 && (
          <div className="mt-2.5">
            <CveList cves={article.cve} limit={2} />
          </div>
        )}
        <OriginalHeadline article={article} variant="grid" />
      </div>
    </article>
  );
}
