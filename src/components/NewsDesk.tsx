"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import ArticleCard from "./ArticleCard";
import FilterBar from "./FilterBar";
import Footer from "./Footer";
import { CloseIcon, InfoIcon, SearchIcon } from "./Icons";
import Masthead from "./Masthead";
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
  toggleRelevance,
  type NewsFilters,
  type PeriodValue,
} from "@/lib/filters";
import { joinClasses, pluralize } from "@/lib/format";
import type { NewsData, Relevance } from "@/types/news";

interface NewsDeskProps {
  data: NewsData;
  /** Hora de compilación (ISO). El cliente la sustituye por la hora local al montar. */
  initialNowIso: string;
}

const SECONDARY_LIMIT = 2;

/**
 * Portada interactiva: cabecera, filtros persistentes en la URL, noticia
 * principal, destacadas, cuadrícula y paginación "cargar más".
 *
 * El primer render (servidor y cliente) usa filtros por defecto, fecha de
 * compilación y zona UTC para que la hidratación sea idéntica. Después del
 * montaje se leen los filtros de la URL, se pasa a la hora local y se arranca
 * el reloj del indicador "Actualizado hace X min".
 */
export default function NewsDesk({ data, initialNowIso }: NewsDeskProps) {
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

  const handleToggleRelevance = useCallback((relevance: Relevance) => {
    setFocusId(null);
    setFilters((previous) => ({
      ...previous,
      relevancia: toggleRelevance(previous.relevancia, relevance),
    }));
  }, []);

  const handleClear = useCallback(() => {
    setFocusId(null);
    setFilters(createDefaultFilters());
  }, []);

  const options = useMemo(() => buildFilterOptions(articles), [articles]);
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

  // Antes de hidratar se formatea en UTC para que servidor y cliente coincidan.
  const timeZone = hydrated ? undefined : "UTC";

  return (
    <div id="inicio" className="flex min-h-screen flex-col bg-paper text-ink">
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
        onToggleRelevance={handleToggleRelevance}
        onSelectPeriod={handleSelectPeriod}
        onClear={handleClear}
      />

      <main
        id="portada"
        className="mx-auto w-full max-w-[1320px] flex-1 scroll-mt-28 px-4 py-8 sm:px-6 lg:px-10 lg:py-10"
      >
        {/* Resumen de la selección */}
        <div className="mb-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-rule pb-3 lg:mb-9">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="kicker text-accent">{hasQueryOrFilters ? "Resultados" : "Portada"}</span>
            {canReset && (
              <span className="text-xs text-muted">
                {activeCount > 0
                  ? pluralize(activeCount, "filtro activo", "filtros activos")
                  : "Orden personalizado"}
              </span>
            )}
          </div>
          <p
            role="status"
            aria-live="polite"
            className="font-mono text-[0.68rem] font-medium tracking-[0.04em] text-muted"
          >
            {filtered.length === 0
              ? "0 noticias"
              : `Mostrando ${shownCount} de ${pluralize(filtered.length, "noticia", "noticias")}`}
          </p>
        </div>

        {lead ? (
          <>
            {/* Portada: noticia principal + destacadas */}
            <section
              aria-label="Noticia principal y destacadas"
              className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-0"
            >
              <div
                className={joinClasses(
                  "min-w-0",
                  secondary.length > 0 ? "lg:col-span-8 lg:pr-10 xl:pr-12" : "lg:col-span-12",
                )}
              >
                <ArticleCard
                  article={lead}
                  variant="lead"
                  timeZone={timeZone}
                  focused={focusId === lead.id}
                />
              </div>

              {secondary.length > 0 && (
                <aside
                  aria-label="También en portada"
                  className="min-w-0 lg:col-span-4 lg:border-l lg:border-rule lg:pl-8 xl:pl-10"
                >
                  <div className="mb-5 flex items-center justify-between border-b-2 border-rule-strong pb-2.5">
                    <h2 className="kicker text-ink">También en portada</h2>
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
                  </div>
                  <div className="divide-y divide-rule">
                    {secondary.map((article) => (
                      <div key={article.id} className="py-5 first:pt-0 last:pb-0">
                        <ArticleCard
                          article={article}
                          variant="secondary"
                          timeZone={timeZone}
                          focused={focusId === article.id}
                        />
                      </div>
                    ))}
                  </div>
                </aside>
              )}
            </section>

            {/* Cuadrícula de noticias restantes */}
            {gridRemaining.length > 0 && (
              <section
                aria-labelledby="mas-noticias"
                className="mt-14 border-t-2 border-rule-strong pt-7 lg:mt-16"
              >
                <div className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                  <div>
                    <p className="kicker text-accent">Seguir leyendo</p>
                    <h2
                      id="mas-noticias"
                      className="mt-1.5 font-serif text-3xl font-semibold tracking-[-0.02em] text-ink sm:text-[2.1rem]"
                    >
                      Más noticias
                    </h2>
                  </div>
                  <p className="text-xs text-muted">
                    {filters.orden === "relevancia"
                      ? "Ordenadas por relevancia editorial"
                      : "Ordenadas de más reciente a más antigua"}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:gap-6 xl:grid-cols-3">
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
                      className="group inline-flex h-11 items-center gap-2.5 rounded-full border border-rule-strong bg-surface px-6 text-[0.7rem] font-bold uppercase tracking-[0.12em] text-ink transition-colors hover:bg-ink hover:text-paper"
                    >
                      Cargar más noticias
                      <span className="rounded-full bg-paper-soft px-2 py-0.5 font-mono text-[0.65rem] font-semibold tracking-normal text-muted transition-colors group-hover:bg-paper/15 group-hover:text-paper">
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
          <div className="flex min-h-[380px] flex-col items-center justify-center rounded-xl border border-dashed border-rule bg-surface/60 px-6 py-14 text-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-rule bg-paper text-muted">
              <SearchIcon className="h-5 w-5" />
            </span>
            <h2 className="mt-5 text-balance font-serif text-3xl font-semibold tracking-[-0.02em] text-ink">
              {hasQueryOrFilters || canReset
                ? "Sin noticias con estos filtros"
                : "Todavía no hay noticias publicadas"}
            </h2>
            <p className="mt-2.5 max-w-md text-sm leading-relaxed text-muted">
              {hasQueryOrFilters || canReset
                ? "No hay resultados para la combinación actual de fecha, relevancia, país, categoría, fuente y búsqueda. Prueba a ampliar el periodo o restablecer los filtros."
                : "La próxima ingesta automática volverá a consultar las fuentes. Mientras tanto, puedes revisar la configuración del proyecto."}
            </p>
            {canReset && (
              <button
                type="button"
                onClick={handleClear}
                className="mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition-opacity hover:opacity-85"
              >
                <CloseIcon className="h-4 w-4" />
                Restablecer filtros
              </button>
            )}
          </div>
        )}
      </main>

      <Footer
        lastUpdated={data.lastUpdated}
        now={now}
        totalArticles={totalCount}
        sources={options.sources}
      />
    </div>
  );
}
