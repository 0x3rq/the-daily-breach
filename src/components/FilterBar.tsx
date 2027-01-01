"use client";

import type { CSSProperties, ReactNode } from "react";
import { SEVERITY_META } from "@/lib/constants";
import type { FilterOptions, NewsFilters, PeriodValue } from "@/lib/filters";
import { joinClasses } from "@/lib/format";
import { CATEGORIES, SEVERITY_LEVELS, type Category, type Severity } from "@/types/news";
import { CalendarIcon, ChevronDownIcon, CloseIcon, SearchIcon } from "./Icons";

interface FilterBarProps {
  filters: NewsFilters;
  options: FilterOptions;
  activeCount: number;
  canReset: boolean;
  onPatch: (patch: Partial<NewsFilters>) => void;
  onToggleSeverity: (severity: Severity) => void;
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

const SEVERITY_CLASS: Record<Severity, string> = {
  Informativo: "sev-info",
  Normal: "sev-norm",
  Importante: "sev-imp",
  Crítico: "sev-crit",
};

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
        className="select appearance-none pr-8"
      >
        {children}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted" />
    </div>
  );
}

/**
 * Barra de búsqueda y filtros de vidrio. Es controlada: todo el estado vive
 * en NewsDesk y se refleja en la URL. Permanece estática al hacer scroll.
 */
export default function FilterBar({
  filters,
  options,
  activeCount,
  canReset,
  onPatch,
  onToggleSeverity,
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
      id="filtros"
      aria-label="Buscar y filtrar noticias"
      className="filters glass reveal"
      style={{ "--d": "0.1s" } as CSSProperties}
    >
      {/* Búsqueda, periodo y orden */}
      <div className="f-row">
        <label className="search-cell cell">
          <SearchIcon className="ic ic-sm" />
          <span className="sr-only">Buscar noticias por titular, resumen, fuente o CVE</span>
          <input
            id="news-search"
            type="search"
            value={filters.q}
            onChange={(event) => onPatch({ q: event.target.value })}
            placeholder="Buscar por titular, resumen, fuente o CVE…"
            maxLength={120}
            autoComplete="off"
            spellCheck={false}
            className="search-input"
          />
          {filters.q.length > 0 ? (
            <button
              type="button"
              onClick={() => onPatch({ q: "" })}
              aria-label="Borrar búsqueda"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-white/10 hover:text-ink"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd aria-hidden="true">→</kbd>
          )}
        </label>

        <div
          role="group"
          aria-label="Filtrar por fecha de publicación"
          className="no-scrollbar seg max-w-full overflow-x-auto"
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
                className={joinClasses("seg-btn", active && "active")}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="f-right">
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
                className="date-input w-[9.6rem]"
              />
            </label>
          )}

          <span className="kicker hidden text-muted sm:inline">Orden</span>
          <div role="group" aria-label="Ordenar noticias" className="seg">
            <button
              type="button"
              title="Más recientes primero"
              aria-pressed={filters.orden === "recientes"}
              onClick={() => onPatch({ orden: "recientes" })}
              className={joinClasses("seg-btn", filters.orden === "recientes" && "active")}
            >
              Recientes
            </button>
            <button
              type="button"
              title="Mayor gravedad primero"
              aria-pressed={filters.orden === "gravedad"}
              onClick={() => onPatch({ orden: "gravedad" })}
              className={joinClasses("seg-btn", filters.orden === "gravedad" && "active")}
            >
              Gravedad
            </button>
          </div>
        </div>
      </div>

      {/* Gravedad múltiple, país, categoría y fuente */}
      <div className="f-row second">
        <span className="kicker mr-1 hidden text-muted xl:inline">Gravedad</span>

        {[...SEVERITY_LEVELS].reverse().map((severity) => {
          const meta = SEVERITY_META[severity];
          const selected = filters.gravedad.includes(severity);
          return (
            <button
              key={severity}
              type="button"
              aria-pressed={selected}
              title={meta.description}
              onClick={() => onToggleSeverity(severity)}
              className={joinClasses("sev-chip", SEVERITY_CLASS[severity], selected && "active")}
            >
              <i aria-hidden="true" />
              <span className="font-semibold">{severity}</span>
              <span>{options.severityCounts[severity]}</span>
            </button>
          );
        })}

        {/* Atajo de país: toda la cobertura española con un clic. */}
        <button
          type="button"
          aria-pressed={spainSelected}
          title={spainSelected ? "Quitar el filtro de España" : "Ver solo las noticias de España"}
          onClick={() => onPatch({ pais: spainSelected ? "todos" : "ES" })}
          className={joinClasses("sev-chip", spainSelected && "active")}
          style={{ "--sev": "var(--amber)" } as CSSProperties}
        >
          <span aria-hidden="true" className="text-[0.9rem] leading-none">
            🇪🇸
          </span>
          <span className="font-semibold">España</span>
          <span>{spainCount}</span>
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
            className="sev-chip ml-auto active"
            style={{ "--sev": "var(--accent)" } as CSSProperties}
          >
            <CloseIcon className="h-3.5 w-3.5" />
            Restablecer{activeCount > 0 ? ` (${activeCount})` : ""}
          </button>
        )}
      </div>
    </section>
  );
}
