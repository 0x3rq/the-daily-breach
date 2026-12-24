"use client";

import type { ReactNode } from "react";
import { RELEVANCE_META } from "@/lib/constants";
import type { FilterOptions, NewsFilters, PeriodValue } from "@/lib/filters";
import { joinClasses } from "@/lib/format";
import { CATEGORIES, RELEVANCE_LEVELS, type Category, type Relevance } from "@/types/news";
import { CalendarIcon, ChevronDownIcon, CloseIcon, SearchIcon } from "./Icons";

interface FilterBarProps {
  filters: NewsFilters;
  options: FilterOptions;
  activeCount: number;
  canReset: boolean;
  onPatch: (patch: Partial<NewsFilters>) => void;
  onToggleRelevance: (relevance: Relevance) => void;
  onSelectPeriod: (period: PeriodValue) => void;
  onClear: () => void;
}

const PERIOD_OPTIONS: ReadonlyArray<{ value: PeriodValue; label: string; title: string }> = [
  { value: "todo", label: "Todo", title: "Mostrar todas las fechas" },
  { value: "hoy", label: "Hoy", title: "Noticias publicadas hoy" },
  { value: "ayer", label: "Ayer", title: "Noticias publicadas ayer" },
  { value: "7d", label: "7 días", title: "Noticias de hoy y los seis días anteriores" },
  { value: "30d", label: "30 días", title: "Noticias de hoy y los 29 días anteriores (último mes)" },
  { value: "fecha", label: "Fecha exacta", title: "Elegir un día concreto" },
];

const SEGMENT_BASE =
  "inline-flex h-7 items-center justify-center whitespace-nowrap rounded-md px-2.5 text-[0.72rem] font-semibold transition-colors sm:px-3";
const SEGMENT_ACTIVE = "bg-ink text-paper shadow-sm";
const SEGMENT_INACTIVE = "text-muted hover:bg-paper hover:text-ink";

interface FilterSelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}

function FilterSelect({ id, label, value, onChange, children }: FilterSelectProps) {
  return (
    <div className="relative inline-flex items-center">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 cursor-pointer appearance-none rounded-full border border-rule bg-surface pl-3 pr-8 text-xs font-medium text-ink-soft transition-colors hover:border-rule-strong hover:text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
      >
        {children}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted" />
    </div>
  );
}

/**
 * Barra de búsqueda y filtros. Es controlada: todo el estado vive en NewsDesk
 * y se refleja en la URL. En escritorio queda fija al hacer scroll.
 */
export default function FilterBar({
  filters,
  options,
  activeCount,
  canReset,
  onPatch,
  onToggleRelevance,
  onSelectPeriod,
  onClear,
}: FilterBarProps) {
  const categoryCounts = new Map<Category, number>(
    options.categories.map((category) => [category.value, category.count]),
  );
  const categoryValues = CATEGORIES.filter(
    (category) => categoryCounts.has(category) || category === filters.categoria,
  );

  const countries = options.countries.some((country) => country.codigo === filters.pais)
    ? options.countries
    : filters.pais === "todos"
      ? options.countries
      : [...options.countries, { codigo: filters.pais, nombre: filters.pais, count: 0 }];

  const sourceValues = options.sources.some((source) => source.value === filters.fuente)
    ? options.sources.map((source) => source.value)
    : filters.fuente === "todas"
      ? options.sources.map((source) => source.value)
      : [...options.sources.map((source) => source.value), filters.fuente];

  const sourceCounts = new Map(options.sources.map((source) => [source.value, source.count]));
  const spainCount = options.countries.find((country) => country.codigo === "ES")?.count ?? 0;
  const spainSelected = filters.pais === "ES";

  return (
    <section
      aria-label="Buscar y filtrar noticias"
      className="relative z-30 border-b border-rule bg-paper/95 shadow-[0_1px_0_rgba(30,25,20,0.03)] backdrop-blur-md xl:sticky xl:top-0"
    >
      <div className="mx-auto max-w-[1320px] space-y-3 px-4 py-3 sm:px-6 lg:px-10">
        {/* Búsqueda, periodo y orden */}
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="relative min-w-0 flex-1">
            <label htmlFor="news-search" className="sr-only">
              Buscar noticias por titular, resumen, fuente o CVE
            </label>
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              id="news-search"
              type="search"
              value={filters.q}
              onChange={(event) => onPatch({ q: event.target.value })}
              placeholder="Buscar por titular, resumen, fuente o CVE…"
              maxLength={120}
              autoComplete="off"
              spellCheck={false}
              className="search-input h-9 w-full rounded-lg border border-rule bg-surface pl-9 pr-9 text-sm text-ink placeholder:text-muted/80 transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
            {filters.q.length > 0 && (
              <button
                type="button"
                onClick={() => onPatch({ q: "" })}
                aria-label="Borrar búsqueda"
                className="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted transition-colors hover:bg-paper-soft hover:text-ink"
              >
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between xl:justify-end">
            <div className="flex min-w-0 items-center gap-2">
              <div
                role="group"
                aria-label="Filtrar por fecha de publicación"
                className="no-scrollbar flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-rule bg-paper-soft p-0.5"
              >
                {PERIOD_OPTIONS.map((option) => {
                  const active = filters.periodo === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      title={option.title}
                      aria-pressed={active}
                      onClick={() => onSelectPeriod(option.value)}
                      className={joinClasses(SEGMENT_BASE, active ? SEGMENT_ACTIVE : SEGMENT_INACTIVE)}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              {filters.periodo === "fecha" && (
                <label className="relative inline-flex shrink-0 items-center">
                  <span className="sr-only">Fecha exacta</span>
                  <CalendarIcon className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted" />
                  <input
                    type="date"
                    value={filters.fecha}
                    onChange={(event) =>
                      onPatch(
                        event.target.value
                          ? { fecha: event.target.value, periodo: "fecha" }
                          : { fecha: "", periodo: "todo" },
                      )
                    }
                    className="h-8 w-[9.4rem] rounded-lg border border-rule bg-surface pl-8 pr-2 text-xs font-medium text-ink transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                  />
                </label>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="kicker hidden text-muted sm:inline">Orden</span>
              <div
                role="group"
                aria-label="Ordenar noticias"
                className="flex items-center gap-0.5 rounded-lg border border-rule bg-paper-soft p-0.5"
              >
                <button
                  type="button"
                  title="Más recientes primero"
                  aria-pressed={filters.orden === "recientes"}
                  onClick={() => onPatch({ orden: "recientes" })}
                  className={joinClasses(
                    SEGMENT_BASE,
                    filters.orden === "recientes" ? SEGMENT_ACTIVE : SEGMENT_INACTIVE,
                  )}
                >
                  Recientes
                </button>
                <button
                  type="button"
                  title="Mayor relevancia primero"
                  aria-pressed={filters.orden === "relevancia"}
                  onClick={() => onPatch({ orden: "relevancia" })}
                  className={joinClasses(
                    SEGMENT_BASE,
                    filters.orden === "relevancia" ? SEGMENT_ACTIVE : SEGMENT_INACTIVE,
                  )}
                >
                  Relevancia
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Relevancia múltiple, país, categoría y fuente */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2 border-t border-rule/80 pt-3">
          <span className="kicker mr-1 hidden text-muted xl:inline">Relevancia</span>

          {RELEVANCE_LEVELS.map((relevance) => {
            const meta = RELEVANCE_META[relevance];
            const selected = filters.relevancia.includes(relevance);
            return (
              <button
                key={relevance}
                type="button"
                aria-pressed={selected}
                title={meta.description}
                onClick={() => onToggleRelevance(relevance)}
                className={joinClasses(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
                  selected
                    ? `relevance-chip--active-${meta.slug}`
                    : "border-rule bg-surface text-ink-soft hover:border-rule-strong hover:text-ink",
                )}
              >
                <span
                  aria-hidden="true"
                  className={joinClasses("h-1.5 w-1.5 rounded-full", `relevance-dot-${meta.slug}`)}
                />
                <span>{relevance}</span>
                <span
                  className={joinClasses(
                    "font-mono text-[0.65rem] font-medium",
                    selected ? "opacity-75" : "text-muted",
                  )}
                >
                  {options.relevanceCounts[relevance]}
                </span>
              </button>
            );
          })}

          {/* Atajo de país: toda la cobertura española con un clic. */}
          <button
            type="button"
            aria-pressed={spainSelected}
            title={spainSelected ? "Quitar el filtro de España" : "Ver solo las noticias de España"}
            onClick={() => onPatch({ pais: spainSelected ? "todos" : "ES" })}
            className={joinClasses(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
              spainSelected
                ? "border-accent bg-accent-soft text-accent"
                : "border-rule bg-surface text-ink-soft hover:border-rule-strong hover:text-ink",
            )}
          >
            <span aria-hidden="true">🇪🇸</span>
            <span>España</span>
            <span className={joinClasses("font-mono text-[0.65rem] font-medium", spainSelected ? "opacity-80" : "text-muted")}>
              {spainCount}
            </span>
          </button>

          <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-rule sm:block" />

          <FilterSelect
            id="filter-country"
            label="Filtrar por país"
            value={filters.pais}
            onChange={(value) => onPatch({ pais: value })}
          >
            <option value="todos">País: todos</option>
            {countries.map((country) => (
              <option key={country.codigo} value={country.codigo}>
                {country.nombre} ({country.count})
              </option>
            ))}
          </FilterSelect>

          <FilterSelect
            id="filter-category"
            label="Filtrar por categoría"
            value={filters.categoria}
            onChange={(value) => onPatch({ categoria: value })}
          >
            <option value="todas">Categoría: todas</option>
            {categoryValues.map((category) => (
              <option key={category} value={category}>
                {category} ({categoryCounts.get(category) ?? 0})
              </option>
            ))}
          </FilterSelect>

          <FilterSelect
            id="filter-source"
            label="Filtrar por fuente"
            value={filters.fuente}
            onChange={(value) => onPatch({ fuente: value })}
          >
            <option value="todas">Fuente: todas</option>
            {sourceValues.map((source) => (
              <option key={source} value={source}>
                {source} ({sourceCounts.get(source) ?? 0})
              </option>
            ))}
          </FilterSelect>

          {canReset && (
            <button
              type="button"
              onClick={onClear}
              className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-accent transition-colors hover:bg-accent-soft"
            >
              <CloseIcon className="h-3.5 w-3.5" />
              Restablecer{activeCount > 0 ? ` (${activeCount})` : ""}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
