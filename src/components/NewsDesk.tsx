"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import worldMap from "@/lib/world-map.json";
import ArticleCard from "./ArticleCard";
import FilterBar from "./FilterBar";
import Footer from "./Footer";
import { CloseIcon, GlobeIcon, InfoIcon, SearchIcon } from "./Icons";
import Masthead from "./Masthead";
import ScrollToTop from "./ScrollToTop";
import { buildCountryMapData, heatLevel, HEAT_LEVELS } from "@/lib/country-map";
import { INITIAL_VISIBLE, LOAD_STEP } from "@/lib/constants";
import {
  buildFilterOptions,
  countActiveFilters,
  createDefaultFilters,
  filterAndSortNews,
  filtersFromSearchParams,
  filtersToSearchParams,
  hasNonDefaultFilters,
  isValidDateKey,
  selectLead,
  toLocalDateKey,
  toggleSeverity,
  type NewsFilters,
  type PeriodValue,
} from "@/lib/filters";
import { joinClasses, pluralize } from "@/lib/format";
import type { NewsData, Severity } from "@/types/news";

interface NewsDeskProps {
  data: NewsData;
  /** Hora de compilación (ISO). El cliente la sustituye por la hora local al montar. */
  initialNowIso: string;
}

const SECONDARY_LIMIT = 2;

/**
 * Portada interactiva: cabecera, filtros persistentes en la URL, noticia
 * principal, destacadas, cuadrícula, panel del mapa mundial y paginación.
 */
export default function NewsDesk({ data, initialNowIso }: NewsDeskProps) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.trim() ?? "";
  const articles = data.articles;

  const [filters, setFilters] = useState<NewsFilters>(createDefaultFilters);
  const [now, setNow] = useState<Date>(() => new Date(initialNowIso));
  const [hydrated, setHydrated] = useState(false);
  const [urlReady, setUrlReady] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  /** Noticia señalada por `?noticia=<id>` (enlaces desde el widget de Android). */
  const [focusId, setFocusId] = useState<string | null>(null);

  /* Hidratación y reloj: hora local del visitante, refresco cada 30 s. */
  useEffect(() => {
    setNow(new Date());
    setHydrated(true);
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  /* Atajo ⌘K / Ctrl+K para enfocar el buscador. */
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        const input = document.getElementById("news-search");
        if (input instanceof HTMLInputElement) {
          event.preventDefault();
          window.scrollTo({ top: 0, behavior: "smooth" });
          input.focus({ preventScroll: true });
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  /* Lee los filtros de la URL al cargar y atiende atrás/adelante del navegador. */
  useEffect(() => {
    function applyFromLocation() {
      const params = new URLSearchParams(window.location.search);
      setFilters(filtersFromSearchParams(params));
      const rawFocus = (params.get("noticia") ?? "").trim();
      setFocusId(rawFocus && rawFocus.length <= 80 ? rawFocus : null);
    }
    applyFromLocation();
    setUrlReady(true);
    window.addEventListener("popstate", applyFromLocation);
    return () => window.removeEventListener("popstate", applyFromLocation);
  }, []);

  /* Refleja los filtros en la URL sin recargar ni crear entradas de historial. */
  useEffect(() => {
    if (!urlReady) return;
    const params = filtersToSearchParams(filters);
    if (focusId) params.set("noticia", focusId);
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [filters, focusId, urlReady]);

  /* Cada cambio de filtros vuelve a empezar la paginación de la cuadrícula. */
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE);
  }, [filters]);

  /* Enlace profundo ?noticia=<id>: asegura que la tarjeta esté visible y baja hasta ella. */
  useEffect(() => {
    if (!hydrated || !focusId) return;
    const gridIndex = gridRemaining.findIndex((article) => article.id === focusId);
    if (gridIndex >= 0) {
      setVisibleCount((count) => Math.max(count, gridIndex + 1));
    }
    const timer = window.setTimeout(() => {
      const element = document.getElementById(`noticia-${focusId}`);
      if (element) element.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 350);
    return () => window.clearTimeout(timer);
    // Solo debe repetirse al llegar el foco o al hidratar, no en cada refresco del reloj.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, focusId]);

  const handlePatch = useCallback((patch: Partial<NewsFilters>) => {
    setFocusId(null);
    setFilters((previous) => ({ ...previous, ...patch }));
  }, []);

  const handleSelectPeriod = useCallback((periodo: PeriodValue) => {
    setFocusId(null);
    setFilters((previous) => {
      if (periodo === "fecha") {
        const fecha = isValidDateKey(previous.fecha) ? previous.fecha : toLocalDateKey(new Date());
        return { ...previous, periodo, fecha };
      }
      return { ...previous, periodo, fecha: "" };
    });
  }, []);

  const handleToggleSeverity = useCallback((severity: Severity) => {
    setFocusId(null);
    setFilters((previous) => ({
      ...previous,
      gravedad: toggleSeverity(previous.gravedad, severity),
    }));
  }, []);

  const handleClear = useCallback(() => {
    setFocusId(null);
    setFilters(createDefaultFilters());
  }, []);

  const options = useMemo(() => buildFilterOptions(articles), [articles]);
  const mapData = useMemo(() => buildCountryMapData(articles), [articles]);
  const filtered = useMemo(
    () => filterAndSortNews(articles, filters, now),
    [articles, filters, now],
  );

  const lead = useMemo(() => selectLead(filtered, filters.orden), [filtered, filters.orden]);
  const secondary = useMemo(() => {
    if (!lead) return [];
    return filtered.filter((article) => article.id !== lead.id).slice(0, SECONDARY_LIMIT);
  }, [filtered, lead]);

  const gridRemaining = useMemo(() => {
    if (!lead) return [];
    const shownIds = new Set([lead.id, ...secondary.map((article) => article.id)]);
    return filtered.filter((article) => !shownIds.has(article.id));
  }, [filtered, lead, secondary]);

  const visibleGrid = gridRemaining.slice(0, visibleCount);
  const remainingCount = gridRemaining.length - visibleGrid.length;
  const hasMore = remainingCount > 0;
  const shownCount = lead ? 1 + secondary.length + visibleGrid.length : 0;

  const activeCount = countActiveFilters(filters);
  const canReset = hasNonDefaultFilters(filters);
  const hasQueryOrFilters = activeCount > 0;
  const showDemoNotice = data.esDemo || articles.some((article) => article.demo);
  const totalCount = articles.length;
  const nonInformativoCount = articles.length - mapData.excludedInformativo;
  const topCountries = mapData.countries.slice(0, 6);

  // Antes de hidratar se formatea en UTC para que servidor y cliente coincidan.
  const timeZone = hydrated ? undefined : "UTC";

  return (
    <div id="inicio" className="relative flex min-h-screen flex-col">
      <Masthead now={now} hydrated={hydrated} lastUpdated={data.lastUpdated} />

      {showDemoNotice && (
        <div className="demo-notice" role="note" aria-label="Aviso de edición de muestra">
          <div className="mx-auto flex max-w-[1320px] items-start gap-2.5 px-4 py-2.5 sm:items-center sm:px-6 lg:px-10">
            <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0" />
            <p className="text-[0.78rem] leading-snug sm:text-[0.8rem]">
              <strong className="font-semibold">Edición de muestra.</strong> Las noticias de esta portada son
              ficticias y sirven para previsualizar el diseño; se sustituirán automáticamente por noticias reales
              en la primera ingesta.
            </p>
          </div>
        </div>
      )}

      <FilterBar
        filters={filters}
        options={options}
        activeCount={activeCount}
        canReset={canReset}
        onPatch={handlePatch}
        onToggleSeverity={handleToggleSeverity}
        onSelectPeriod={handleSelectPeriod}
        onClear={handleClear}
      />

      <main id="portada" className="page flex-1 scroll-mt-28">
        {/* Resumen de la selección */}
        <div className="edition-line reveal" style={{ "--d": "0.08s" } as CSSProperties}>
          <span className="kicker">{hasQueryOrFilters ? "Resultados" : "Portada"}</span>
          {canReset && (
            <span>
              {activeCount > 0 ? pluralize(activeCount, "filtro activo", "filtros activos") : "Orden personalizado"}
            </span>
          )}
          <span className="push">
            <span role="status" aria-live="polite">
              {filtered.length === 0
                ? "0 noticias"
                : `Mostrando ${shownCount} de ${pluralize(filtered.length, "noticia", "noticias")}`}
            </span>
          </span>
        </div>

        {lead ? (
          <>
            {/* Portada: noticia principal + destacadas */}
            <section aria-label="Noticia principal y destacadas" className="lead-grid">
              <div className="lead-wrap reveal" style={{ "--d": "0.14s" } as CSSProperties}>
                <ArticleCard
                  article={lead}
                  variant="lead"
                  timeZone={timeZone}
                  focused={focusId === lead.id}
                />
              </div>

              {secondary.length > 0 && (
                <aside aria-label="También en portada" className="side">
                  {secondary.map((article, index) => (
                    <div
                      key={article.id}
                      className="reveal flex"
                      style={{ "--d": `${0.2 + index * 0.06}s` } as CSSProperties}
                    >
                      <ArticleCard
                        article={article}
                        variant="secondary"
                        timeZone={timeZone}
                        focused={focusId === article.id}
                      />
                    </div>
                  ))}
                </aside>
              )}
            </section>

            {/* Cuadrícula de noticias restantes */}
            {gridRemaining.length > 0 && (
              <section aria-labelledby="mas-noticias" className="mt-10">
                <div className="section-head">
                  <div>
                    <p className="kicker text-accent">Seguir leyendo</p>
                    <h2 id="mas-noticias" className="mt-1">
                      Más noticias
                    </h2>
                  </div>
                  <p className="sub">
                    {filters.orden === "gravedad"
                      ? "Ordenadas por gravedad"
                      : "Ordenadas de más reciente a más antigua"}
                    <i aria-hidden="true" />
                    {pluralize(gridRemaining.length, "noticia relevante", "relevantes")}
                  </p>
                </div>

                <div className="news-grid">
                  {visibleGrid.map((article) => (
                    <ArticleCard
                      key={article.id}
                      article={article}
                      variant="grid"
                      timeZone={timeZone}
                      focused={focusId === article.id}
                    />
                  ))}
                </div>

                {hasMore ? (
                  <div className="mt-10 flex flex-col items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((count) => count + LOAD_STEP)}
                      className="btn-glass load-more"
                    >
                      Cargar más noticias
                      <span className="cell rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] font-semibold tracking-normal text-muted">
                        +{Math.min(LOAD_STEP, remainingCount)}
                      </span>
                    </button>
                    <p className="text-[0.72rem] text-muted">
                      Quedan {pluralize(remainingCount, "noticia", "noticias")} por mostrar
                    </p>
                  </div>
                ) : (
                  <div className="mt-10 flex items-center justify-center gap-3 text-[0.66rem] font-semibold uppercase tracking-[0.18em] text-muted">
                    <span aria-hidden="true" className="h-px w-10 bg-rule" />
                    Fin de los resultados
                    <span aria-hidden="true" className="h-px w-10 bg-rule" />
                  </div>
                )}
              </section>
            )}
          </>
        ) : (
          <div className="empty-state glass">
            <span className="cell inline-flex h-12 w-12 items-center justify-center rounded-2xl text-muted">
              <SearchIcon className="h-5 w-5" />
            </span>
            <h2>
              {hasQueryOrFilters || canReset
                ? "Sin noticias con estos filtros"
                : "Todavía no hay noticias publicadas"}
            </h2>
            <p>
              {hasQueryOrFilters || canReset
                ? "No hay resultados para la combinación actual de fecha, gravedad, país, categoría, fuente y búsqueda. Prueba a ampliar el periodo o restablecer los filtros."
                : "La próxima ingesta automática volverá a consultar las fuentes. Mientras tanto, puedes revisar la configuración del proyecto."}
            </p>
            {canReset && (
              <button type="button" onClick={handleClear} className="btn-primary mt-6">
                <CloseIcon className="h-4 w-4" />
                Restablecer filtros
              </button>
            )}
          </div>
        )}

        {/* Widget del mapa mundial */}
        <section className="glass map-panel reveal" aria-label="Mapa mundial de noticias por país">
          <div className="map-head">
            <div className="map-title">
              <span className="icon icon-lg g-cyan" aria-hidden="true">
                <GlobeIcon className="ic ic-lg" />
              </span>
              <div>
                <h2>Mapa mundial</h2>
                <p>Noticias no informativas por país · últimos 365 días</p>
              </div>
            </div>
            <a className="btn-glass" href={`${basePath}/mapa/`}>
              <span className="icon g-teal" aria-hidden="true">
                <GlobeIcon className="ic" />
              </span>
              Abrir mapa interactivo
            </a>
          </div>

          <div className="map-body">
            <div className="map-figure">
              <svg
                viewBox={worldMap.viewBox}
                role="img"
                aria-label="Mapa mundial: países coloreados según su número de noticias no informativas"
                className="world-map"
              >
                <g>
                  {worldMap.countries.map((country, index) => {
                    const stat = country.id ? mapData.byCode.get(country.id) : undefined;
                    const level = stat ? heatLevel(stat.total, mapData.maxCount) : 0;
                    return (
                      <path
                        key={country.id ?? `${country.name}-${index}`}
                        d={country.d}
                        className={joinClasses("map-country", level > 0 && `map-heat-${level}`)}
                      >
                        <title>
                          {stat ? `${stat.nombre}: ${pluralize(stat.total, "noticia", "noticias")}` : country.name}
                        </title>
                      </path>
                    );
                  })}
                </g>
                <g>
                  {worldMap.markers.map((marker) => {
                    const stat = mapData.byCode.get(marker.id);
                    if (!stat) return null;
                    const level = Math.max(1, heatLevel(stat.total, mapData.maxCount));
                    return (
                      <circle
                        key={marker.id}
                        cx={marker.x}
                        cy={marker.y}
                        r={2.6 + level * 1.15}
                        className={`map-marker map-heat-${level}`}
                      >
                        <title>{`${stat.nombre}: ${pluralize(stat.total, "noticia", "noticias")}`}</title>
                      </circle>
                    );
                  })}
                </g>
              </svg>

              <div className="legend" aria-hidden="true">
                <span>Menos</span>
                <i style={{ background: "var(--map-empty)" }} />
                {Array.from({ length: HEAT_LEVELS }, (_, index) => (
                  <i key={index} style={{ background: `var(--map-heat-${index + 1})` }} />
                ))}
                <span>Más noticias</span>
              </div>

              <div className="stats">
                <div className="stat cell">
                  <b>{nonInformativoCount}</b>
                  <span>noticias no informativas</span>
                </div>
                <div className="stat cell">
                  <b>{mapData.countries.length}</b>
                  <span>países con incidencias</span>
                </div>
              </div>
            </div>

            <div className="map-side">
              <div className="rank-title">Países con más noticias</div>
              {topCountries.map((country, index) => {
                const pct = mapData.maxCount > 0 ? Math.max(6, Math.round((country.total / mapData.maxCount) * 100)) : 0;
                return (
                  <div key={country.codigo} className={joinClasses("rank", pct < 20 && "low")}>
                    <div className="rank-top">
                      <span className="pos">{String(index + 1).padStart(2, "0")}</span>
                      <span className="name">{country.nombre}</span>
                      <span className="count">{country.total}</span>
                    </div>
                    <div className="track">
                      <i style={{ "--pct": `${pct}%` } as CSSProperties} />
                    </div>
                  </div>
                );
              })}
              <a className="btn-glass mt-3" href={`${basePath}/mapa/`}>
                Ver ranking completo
              </a>
            </div>
          </div>
        </section>
      </main>

      <Footer
        lastUpdated={data.lastUpdated}
        now={now}
        totalArticles={totalCount}
        sources={options.sources}
      />
      <ScrollToTop />
    </div>
  );
}
