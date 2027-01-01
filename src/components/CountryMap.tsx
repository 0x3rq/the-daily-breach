"use client";

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import worldMap from "@/lib/world-map.json";
import { buildCountryMapData, heatLevel, HEAT_LEVELS } from "@/lib/country-map";
import { buildFilterOptions } from "@/lib/filters";
import { SEVERITY_META } from "@/lib/constants";
import { countryFlag, formatDateOnly, joinClasses, pluralize } from "@/lib/format";
import { SEVERITY_LEVELS, type NewsArticle, type Severity } from "@/types/news";
import ArticleCard from "./ArticleCard";
import Footer from "./Footer";
import { ArrowLeftIcon, ArrowUpRightIcon, CloseIcon } from "./Icons";
import Masthead from "./Masthead";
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
 * Mapa mundial interactivo: colorea cada país en rojo según su volumen de
 * noticias no informativas y muestra el histórico completo al pulsar uno.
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
    <div id="inicio" className="flex min-h-screen flex-col bg-paper text-ink">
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

      <main
        id="portada"
        className="mx-auto w-full max-w-[1320px] flex-1 scroll-mt-28 px-4 py-8 sm:px-6 lg:px-10 lg:py-10"
      >
        <a
          href={`${basePath}/`}
          className="inline-flex items-center gap-1.5 text-[0.7rem] font-bold uppercase tracking-[0.12em] text-accent no-underline transition-colors hover:text-accent-strong"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Volver a la portada
        </a>

        <header className="mt-5 max-w-3xl">
          <p className="kicker text-accent">Mapa global</p>
          <h2 className="mt-2 text-balance font-serif text-[clamp(2rem,4vw,3.1rem)] font-bold leading-[1.02] tracking-[-0.028em] text-ink">
            La ciberseguridad, país por país
          </h2>
          <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft sm:text-base">
            Ataques, vulnerabilidades, brechas, ransomware, ciberespionaje, fraude y regulación acumulados en el
            último año. Cada país se colorea en rojo según su volumen de noticias —cuanto más intenso, más
            noticias— y se excluyen las informativas. Pulsa un país del mapa o elige uno del ranking para ver su
            histórico completo.
          </p>
        </header>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Mapa mundial */}
          <section aria-label="Mapa mundial de noticias por país" className="min-w-0 lg:col-span-8">
            <div className="rounded-xl border border-rule bg-surface p-3 sm:p-5">
              <div className="rounded-lg bg-paper-soft/70 p-1.5 sm:p-3">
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

              <div className="mt-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 border-t border-rule pt-3.5">
                <div className="flex items-center gap-1.5 text-[0.7rem] text-muted">
                  <span className="mr-0.5">Menos</span>
                  <span
                    aria-hidden="true"
                    title="Sin noticias"
                    className="inline-block h-2.5 w-3.5 rounded-[2px] border border-rule"
                    style={{ background: "var(--map-empty)" }}
                  />
                  {Array.from({ length: HEAT_LEVELS }, (_, index) => (
                    <span
                      key={index}
                      aria-hidden="true"
                      className="inline-block h-2.5 w-3.5 rounded-[2px] border border-rule"
                      style={{ background: `var(--map-heat-${index + 1})` }}
                    />
                  ))}
                  <span className="ml-0.5">Más noticias</span>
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
            <div className="flex h-full flex-col rounded-xl border border-rule bg-surface p-5">
              <p className="kicker text-accent">Ranking</p>
              <h2
                id="ranking-title"
                className="mt-1.5 font-serif text-2xl font-semibold tracking-[-0.02em] text-ink"
              >
                Países con más noticias
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Sin contar las informativas. Pulsa un país para ver su histórico.
              </p>

              {mapData.countries.length > 0 ? (
                <ol className="mt-4 max-h-[430px] space-y-1 overflow-y-auto pr-1">
                  {mapData.countries.map((country, index) => {
                    const isSelected = selectedCode === country.codigo;
                    return (
                      <li key={country.codigo}>
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          title={`Ver noticias de ${country.nombre}`}
                          onClick={() => handleSelect(country.codigo)}
                          className={joinClasses(
                            "flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors",
                            isSelected
                              ? "border-accent bg-accent-soft"
                              : "border-transparent hover:border-rule hover:bg-paper-soft",
                          )}
                        >
                          <span className="w-4 shrink-0 text-right font-mono text-[0.62rem] text-muted">
                            {index + 1}
                          </span>
                          <span aria-hidden="true" className="text-[0.95em] leading-none">
                            {countryFlag(country.codigo)}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[0.82rem] font-semibold text-ink">
                            {country.nombre}
                          </span>
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-paper-soft"
                          >
                            <span
                              className="block h-full rounded-full bg-accent"
                              style={{
                                width: `${Math.max(8, Math.round((country.total / mapData.maxCount) * 100))}%`,
                              }}
                            />
                          </span>
                          <span className="w-7 shrink-0 text-right font-mono text-[0.72rem] font-semibold text-ink-soft">
                            {country.total}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="mt-5 rounded-lg border border-dashed border-rule px-4 py-6 text-center text-sm text-muted">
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
            <div className="rounded-xl border border-rule bg-surface p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
                <div className="min-w-0">
                  <p className="kicker text-accent">Histórico por país</p>
                  <h2
                    id="pais-detalle-titulo"
                    className="mt-1.5 text-balance font-serif text-3xl font-semibold tracking-[-0.02em] text-ink sm:text-[2.1rem]"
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
                  <a
                    href={`${basePath}/?pais=${selected.codigo}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-[0.68rem] font-bold uppercase tracking-[0.1em] text-paper no-underline transition-opacity hover:opacity-80"
                  >
                    Ver en portada
                    <ArrowUpRightIcon className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setSelectedCode(null)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-rule bg-surface px-4 text-[0.68rem] font-bold uppercase tracking-[0.1em] text-ink-soft transition-colors hover:border-rule-strong hover:text-ink"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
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
                  <span
                    key={categoria}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-paper-soft px-2.5 py-1 text-[0.68rem] font-medium text-ink-soft"
                  >
                    {categoria}
                    <span className="font-mono text-[0.62rem] text-muted">{count}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b-2 border-rule-strong pb-3">
              <div>
                <p className="kicker text-accent">Histórico</p>
                <h3 className="mt-1.5 font-serif text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-[1.85rem]">
                  Noticias de {selected.nombre}
                </h3>
              </div>
              <p className="text-xs text-muted">De más reciente a más antigua</p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:gap-6 xl:grid-cols-3">
              {visibleArticles.map((article) => (
                <ArticleCard key={article.id} article={article} variant="grid" timeZone={timeZone} />
              ))}
            </div>

            {remainingCount > 0 && (
              <div className="mt-9 flex flex-col items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setVisibleCount((count) => count + HISTORY_PAGE)}
                  className="group inline-flex h-11 items-center gap-2.5 rounded-full border border-rule-strong bg-surface px-6 text-[0.7rem] font-bold uppercase tracking-[0.12em] text-ink transition-colors hover:bg-ink hover:text-paper"
                >
                  Mostrar más noticias
                  <span className="rounded-full bg-paper-soft px-2 py-0.5 font-mono text-[0.65rem] font-semibold tracking-normal text-muted transition-colors group-hover:bg-paper/15 group-hover:text-paper">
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
          <p className="mt-8 rounded-xl border border-dashed border-rule bg-surface/60 px-5 py-6 text-center text-sm text-muted">
            Selecciona un país en el mapa o en el ranking para consultar cuántas noticias acumula, su gravedad y el
            histórico completo.
          </p>
        )}

        <p className="mt-6 text-[0.72rem] leading-relaxed text-muted">
          El mapa cuenta las noticias no informativas del último año agrupadas por país. Las noticias globales o sin
          país concreto no se asignan a ningún territorio.
        </p>
      </main>

      <Footer lastUpdated={lastUpdated} now={now} totalArticles={articles.length} sources={sources} />
    </div>
  );
}
