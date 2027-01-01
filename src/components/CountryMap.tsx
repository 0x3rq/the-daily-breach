"use client";

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import worldMap from "@/lib/world-map.json";
import { buildCountryMapData, heatLevel, HEAT_LEVELS } from "@/lib/country-map";
import { buildFilterOptions } from "@/lib/filters";
import { countryFlag, formatDateOnly, joinClasses, pluralize } from "@/lib/format";
import { SEVERITY_LEVELS, type NewsArticle, type Severity } from "@/types/news";
import ArticleCard from "./ArticleCard";
import Footer from "./Footer";
import { ArrowLeftIcon, ArrowUpRightIcon, CloseIcon, GlobeIcon } from "./Icons";
import Masthead from "./Masthead";
import ScrollToTop from "./ScrollToTop";
import SeverityBadge from "./SeverityBadge";

interface CountryMapProps {
  articles: NewsArticle[];
  lastUpdated: string;
  /** Hora de compilación (ISO). El cliente la sustituye por la hora local al montar. */
  initialNowIso: string;
  esDemo: boolean;
}

const HISTORY_PAGE = 12;

/**
 * Mapa mundial interactivo: colorea cada país según su volumen de noticias no
 * informativas y muestra el histórico completo al pulsar uno.
 */
export default function CountryMap({ articles, lastUpdated, initialNowIso, esDemo }: CountryMapProps) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.trim() ?? "";

  const [now, setNow] = useState<Date>(() => new Date(initialNowIso));
  const [hydrated, setHydrated] = useState(false);
  const [urlReady, setUrlReady] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE);

  const mapData = useMemo(() => buildCountryMapData(articles), [articles]);
  const sources = useMemo(() => buildFilterOptions(articles).sources, [articles]);

  const selected = selectedCode ? mapData.byCode.get(selectedCode) ?? null : null;

  /* Hidratación y reloj: hora local del visitante, refresco cada 30 s. */
  useEffect(() => {
    setNow(new Date());
    setHydrated(true);
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  /* Lee el país seleccionado de la URL (`?pais=ES`) al cargar y al navegar. */
  useEffect(() => {
    function applyFromLocation() {
      const params = new URLSearchParams(window.location.search);
      const raw = (params.get("pais") ?? "").trim().toUpperCase();
      setSelectedCode(/^[A-Z]{2}$/.test(raw) && mapData.byCode.has(raw) ? raw : null);
    }
    applyFromLocation();
    setUrlReady(true);
    window.addEventListener("popstate", applyFromLocation);
    return () => window.removeEventListener("popstate", applyFromLocation);
  }, [mapData]);

  /* Refleja el país seleccionado en la URL sin recargar ni crear historial. */
  useEffect(() => {
    if (!urlReady) return;
    const params = new URLSearchParams(window.location.search);
    if (selectedCode) params.set("pais", selectedCode);
    else params.delete("pais");
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [selectedCode, urlReady]);

  /* Al cambiar de país se reinicia la paginación del histórico. */
  useEffect(() => {
    setVisibleCount(HISTORY_PAGE);
  }, [selectedCode]);

  /* Al elegir un país se baja hasta su ficha e histórico. */
  useEffect(() => {
    if (!selectedCode) return;
    const timer = window.setTimeout(() => {
      document.getElementById("pais-detalle")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [selectedCode]);

  const handleSelect = useCallback((codigo: string) => {
    setSelectedCode((previous) => (previous === codigo ? null : codigo));
  }, []);

  const handlePathKeyDown = useCallback(
    (event: KeyboardEvent<SVGPathElement | SVGCircleElement>, codigo: string) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        handleSelect(codigo);
      }
    },
    [handleSelect],
  );

  const timeZone = hydrated ? undefined : "UTC";
  const visibleArticles = selected ? selected.articles.slice(0, visibleCount) : [];
  const remainingCount = selected ? selected.articles.length - visibleArticles.length : 0;

  return (
    <div id="inicio" className="relative flex min-h-screen flex-col">
      <Masthead now={now} hydrated={hydrated} lastUpdated={lastUpdated} />

      {esDemo && (
        <div className="demo-notice" role="note" aria-label="Aviso de edición de muestra">
          <div className="mx-auto flex max-w-[1320px] items-start gap-2.5 px-4 py-2.5 sm:items-center sm:px-6 lg:px-10">
            <p className="text-[0.78rem] leading-snug sm:text-[0.8rem]">
              <strong className="font-semibold">Edición de muestra.</strong> Las noticias de este mapa son ficticias y
              sirven para previsualizar el diseño.
            </p>
          </div>
        </div>
      )}

      <main id="portada" className="page flex-1 scroll-mt-28">
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <a
            href={`${basePath}/`}
            className="btn-glass"
          >
            <span className="icon g-ink" aria-hidden="true">
              <ArrowLeftIcon className="ic" />
            </span>
            Volver a la portada
          </a>
        </div>

        <header className="mt-7 max-w-3xl">
          <p className="kicker text-accent">Mapa global</p>
          <h2 className="mt-2 text-balance text-[clamp(2rem,4vw,3.1rem)] font-bold leading-[1.02] tracking-[-0.035em] text-ink">
            La ciberseguridad, país por país
          </h2>
          <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft sm:text-base">
            Ataques, vulnerabilidades, brechas, ransomware, ciberespionaje, fraude y regulación acumulados en el
            último año. Cada país se colorea según su volumen de noticias —cuanto más intenso, más noticias— y se
            excluyen las informativas. Pulsa un país del mapa o elige uno del ranking para ver su histórico completo.
          </p>
        </header>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Mapa mundial */}
          <section aria-label="Mapa mundial de noticias por país" className="min-w-0 lg:col-span-8">
            <div className="glass map-panel-plain">
              <div className="map-surface">
                <svg
                  viewBox={worldMap.viewBox}
                  role="group"
                  aria-label="Mapa mundial: países coloreados según su número de noticias no informativas"
                  className="world-map"
                >
                  <g>
                    {worldMap.countries.map((country, index) => {
                      const stat = country.id ? mapData.byCode.get(country.id) : undefined;
                      const level = stat ? heatLevel(stat.total, mapData.maxCount) : 0;
                      const active = Boolean(stat);
                      const isSelected = Boolean(stat && selectedCode === stat.codigo);
                      const label = stat
                        ? `${stat.nombre}: ${pluralize(stat.total, "noticia", "noticias")}`
                        : country.name;
                      return (
                        <path
                          key={country.id ?? `${country.name}-${index}`}
                          d={country.d}
                          className={joinClasses(
                            "map-country",
                            level > 0 && `map-heat-${level}`,
                            active && "map-country--active",
                            isSelected && "map-country--selected",
                          )}
                          role={active && stat ? "button" : undefined}
                          tabIndex={active && stat ? 0 : undefined}
                          aria-label={active && stat ? label : undefined}
                          aria-pressed={active && stat ? isSelected : undefined}
                          onClick={active && stat ? () => handleSelect(stat.codigo) : undefined}
                          onKeyDown={active && stat ? (event) => handlePathKeyDown(event, stat.codigo) : undefined}
                        >
                          <title>{active && stat ? label : country.name}</title>
                        </path>
                      );
                    })}
                  </g>
                  <g>
                    {worldMap.markers.map((marker) => {
                      const stat = mapData.byCode.get(marker.id);
                      if (!stat) return null;
                      const level = Math.max(1, heatLevel(stat.total, mapData.maxCount));
                      const radius = 2.6 + level * 1.15;
                      const isSelected = selectedCode === stat.codigo;
                      const label = `${stat.nombre}: ${pluralize(stat.total, "noticia", "noticias")}`;
                      return (
                        <circle
                          key={marker.id}
                          cx={marker.x}
                          cy={marker.y}
                          r={isSelected ? radius + 1 : radius}
                          className={joinClasses(
                            "map-marker map-country--active",
                            `map-heat-${level}`,
                            isSelected && "map-country--selected",
                          )}
                          role="button"
                          tabIndex={0}
                          aria-label={label}
                          aria-pressed={isSelected}
                          onClick={() => handleSelect(stat.codigo)}
                          onKeyDown={(event) => handlePathKeyDown(event, stat.codigo)}
                        >
                          <title>{label}</title>
                        </circle>
                      );
                    })}
                  </g>
                </svg>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 px-2 pb-1">
                <div className="legend !mt-0">
                  <span>Menos</span>
                  <i aria-hidden="true" style={{ background: "var(--map-empty)" }} />
                  {Array.from({ length: HEAT_LEVELS }, (_, index) => (
                    <i key={index} aria-hidden="true" style={{ background: `var(--map-heat-${index + 1})` }} />
                  ))}
                  <span>Más noticias</span>
                </div>
                {mapData.countries[0] && (
                  <p className="text-[0.7rem] text-muted">
                    Máximo: {pluralize(mapData.maxCount, "noticia", "noticias")} · {mapData.countries[0].nombre}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Ranking por país */}
          <aside aria-labelledby="ranking-title" className="min-w-0 lg:col-span-4">
            <div className="glass ranking-panel !h-full !rounded-[26px]">
              <div className="flex items-center gap-3">
                <span className="icon g-violet" aria-hidden="true">
                  <GlobeIcon className="ic" />
                </span>
                <div>
                  <p className="kicker text-accent">Ranking</p>
                  <h2 id="ranking-title" className="mt-1 text-[1.35rem] font-bold leading-tight tracking-[-0.03em] text-ink">
                    Países con más noticias
                  </h2>
                </div>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-muted">
                Sin contar las informativas. Pulsa un país para ver su histórico.
              </p>

              {mapData.countries.length > 0 ? (
                <ol className="mt-4 max-h-[430px] space-y-0.5 overflow-y-auto pr-1">
                  {mapData.countries.map((country, index) => {
                    const isSelected = selectedCode === country.codigo;
                    const pct = Math.max(6, Math.round((country.total / mapData.maxCount) * 100));
                    return (
                      <li key={country.codigo}>
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          title={`Ver noticias de ${country.nombre}`}
                          onClick={() => handleSelect(country.codigo)}
                          className={joinClasses("rank-row", isSelected && "active")}
                        >
                          <span className="w-5 shrink-0 text-right font-mono text-[0.62rem] text-muted">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span aria-hidden="true" className="text-[0.95em] leading-none">
                            {countryFlag(country.codigo)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-[0.82rem] font-semibold text-ink">{country.nombre}</span>
                              <span className="shrink-0 font-mono text-[0.72rem] font-semibold text-ink-soft">
                                {country.total}
                              </span>
                            </span>
                            <span className="track !mx-0 !mt-1.5 block">
                              <i style={{ width: `${pct}%` }} />
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="cell mt-5 px-4 py-6 text-center text-sm text-muted">
                  Todavía no hay noticias no informativas por país.
                </p>
              )}

              <p className="mt-auto border-t border-rule pt-3.5 text-[0.72rem] leading-relaxed text-muted">
                Fuera del mapa: {pluralize(mapData.excludedInformativo, "noticia informativa", "noticias informativas")}{" "}
                y {pluralize(mapData.excludedGlobal, "noticia global", "noticias globales")}.
              </p>
            </div>
          </aside>
        </div>

        {selected ? (
          <section id="pais-detalle" aria-labelledby="pais-detalle-titulo" className="mt-10 scroll-mt-24">
            <div className="glass p-5 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
                <div className="min-w-0">
                  <p className="kicker text-accent">Histórico por país</p>
                  <h2
                    id="pais-detalle-titulo"
                    className="mt-1.5 text-balance text-3xl font-bold tracking-[-0.035em] text-ink sm:text-[2.1rem]"
                  >
                    <span aria-hidden="true" className="mr-1.5">
                      {countryFlag(selected.codigo)}
                    </span>
                    {selected.nombre}
                  </h2>
                  <p className="mt-2 text-sm text-muted">
                    {pluralize(selected.total, "noticia", "noticias")} no informativas ·{" "}
                    {formatDateOnly(selected.firstDate, timeZone)} — {formatDateOnly(selected.lastDate, timeZone)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a href={`${basePath}/?pais=${selected.codigo}`} className="btn-primary">
                    Ver en portada
                    <ArrowUpRightIcon className="ic" />
                  </a>
                  <button type="button" onClick={() => setSelectedCode(null)} className="btn-glass">
                    <span className="icon g-ink" aria-hidden="true">
                      <CloseIcon className="ic" />
                    </span>
                    Cerrar
                  </button>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                {[...SEVERITY_LEVELS]
                  .reverse()
                  .filter((severity: Severity) => selected.bySeverity[severity] > 0)
                  .map((severity) => (
                    <span key={severity} className="inline-flex items-center gap-1.5">
                      <SeverityBadge severity={severity} size="sm" />
                      <span className="font-mono text-[0.68rem] font-semibold text-ink-soft">
                        {selected.bySeverity[severity]}
                      </span>
                    </span>
                  ))}
                <span aria-hidden="true" className="mx-1 hidden h-4 w-px bg-rule sm:block" />
                {selected.byCategory.map(({ categoria, count }) => (
                  <span key={categoria} className="sev-chip !h-8 !cursor-default !text-[0.7rem]">
                    {categoria}
                    <span>{count}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="section-head">
              <div>
                <p className="kicker text-accent">Histórico</p>
                <h3 className="mt-1 text-[1.6rem] font-bold tracking-[-0.03em] text-ink sm:text-[1.85rem]">
                  Noticias de {selected.nombre}
                </h3>
              </div>
              <p className="sub">De más reciente a más antigua</p>
            </div>

            <div className="news-grid">
              {visibleArticles.map((article) => (
                <ArticleCard key={article.id} article={article} variant="grid" timeZone={timeZone} />
              ))}
            </div>

            {remainingCount > 0 && (
              <div className="mt-9 flex flex-col items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setVisibleCount((count) => count + HISTORY_PAGE)}
                  className="btn-glass load-more"
                >
                  Mostrar más noticias
                  <span className="cell rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] font-semibold tracking-normal text-muted">
                    +{Math.min(HISTORY_PAGE, remainingCount)}
                  </span>
                </button>
                <p className="text-[0.72rem] text-muted">
                  Quedan {pluralize(remainingCount, "noticia", "noticias")} por mostrar
                </p>
              </div>
            )}
          </section>
        ) : (
          <p className="glass mt-8 px-5 py-7 text-center text-sm text-muted">
            Selecciona un país en el mapa o en el ranking para consultar cuántas noticias acumula, su gravedad y el
            histórico completo.
          </p>
        )}

        <p className="mt-6 px-1 text-[0.72rem] leading-relaxed text-muted">
          El mapa cuenta las noticias no informativas del último año agrupadas por país. Las noticias globales o sin
          país concreto no se asignan a ningún territorio.
        </p>
      </main>

      <Footer lastUpdated={lastUpdated} now={now} totalArticles={articles.length} sources={sources} />
      <ScrollToTop />
    </div>
  );
}
