import { CATEGORIES, SEVERITY_LEVELS, type Category, type NewsArticle, type Severity } from "../types/news";
import { resolveSeverity, SEVERITY_META } from "./constants";

export const PERIOD_VALUES = ["todo", "hoy", "ayer", "7d", "30d", "fecha"] as const;
export type PeriodValue = (typeof PERIOD_VALUES)[number];

export const SORT_VALUES = ["recientes", "gravedad"] as const;
export type SortValue = (typeof SORT_VALUES)[number];

export interface NewsFilters {
  periodo: PeriodValue;
  /** Fecha local YYYY-MM-DD; solo se usa cuando periodo === "fecha". */
  fecha: string;
  gravedad: Severity[];
  /** "todos" o código ISO / GLOBAL. */
  pais: string;
  /** "todas" o una categoría válida. */
  categoria: string;
  /** "todas" o el nombre exacto de la fuente. */
  fuente: string;
  q: string;
  orden: SortValue;
}

export const DEFAULT_FILTERS: NewsFilters = {
  periodo: "todo",
  fecha: "",
  gravedad: [],
  pais: "todos",
  categoria: "todas",
  fuente: "todas",
  q: "",
  orden: "recientes",
};

export function createDefaultFilters(): NewsFilters {
  return { ...DEFAULT_FILTERS, gravedad: [] };
}

/** Orden descendente del semáforo para chips y URLs canónicas. */
const SEVERITY_ORDER_DESC: Severity[] = [...SEVERITY_LEVELS].reverse();

/* ------------------------------------------------------------------ */
/* Fechas locales                                                      */
/* ------------------------------------------------------------------ */

export function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseDateKey(value: string): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const probe = new Date(year, month - 1, day);
  if (probe.getFullYear() !== year || probe.getMonth() !== month - 1 || probe.getDate() !== day) return null;
  return { year, month, day };
}

export function isValidDateKey(value: string): boolean {
  return parseDateKey(value) !== null;
}

/** Diferencia en días de calendario local entre `dateKey` y el día de `now` (0 = hoy, 1 = ayer). */
export function localDayDifference(dateKey: string, now: Date): number | null {
  const target = parseDateKey(dateKey);
  if (!target) return null;
  const targetEpoch = Date.UTC(target.year, target.month - 1, target.day);
  const todayEpoch = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((todayEpoch - targetEpoch) / 86_400_000);
}

/** Devuelve true si la fecha ISO del artículo cae dentro del periodo seleccionado (hora local). */
export function matchesPeriod(isoDate: string, filters: Pick<NewsFilters, "periodo" | "fecha">, now: Date): boolean {
  if (filters.periodo === "todo") return true;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return false;

  if (filters.periodo === "fecha") {
    if (!isValidDateKey(filters.fecha)) return false;
    return toLocalDateKey(date) === filters.fecha;
  }

  const difference = localDayDifference(toLocalDateKey(date), now);
  if (difference === null) return false;
  if (filters.periodo === "hoy") return difference === 0;
  if (filters.periodo === "ayer") return difference === 1;
  // Últimos 7 días = hoy + los seis días anteriores.
  if (filters.periodo === "7d") return difference >= 0 && difference <= 6;
  // Últimos 30 días = hoy + los 29 días anteriores (el mes del histórico).
  return difference >= 0 && difference <= 29;
}

/* ------------------------------------------------------------------ */
/* Búsqueda                                                            */
/* ------------------------------------------------------------------ */

/** Minúsculas, sin acentos y con espacios colapsados para búsquedas tolerantes. */
export function normalizeForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function buildSearchHaystack(article: NewsArticle): string {
  return normalizeForSearch(
    [
      article.titulo_es,
      article.resumen_es,
      article.titulo_original,
      article.fuente,
      article.categoria,
      resolveSeverity(article),
      article.relevancia,
      article.pais.nombre,
      article.pais.codigo,
      article.cve.join(" "),
    ].join(" "),
  );
}

/** Todos los términos escritos deben aparecer en el titular, resumen, fuente, CVE o metadatos. */
export function matchesQuery(article: NewsArticle, query: string): boolean {
  const terms = normalizeForSearch(query).split(" ").filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = buildSearchHaystack(article);
  return terms.every((term) => haystack.includes(term));
}

/* ------------------------------------------------------------------ */
/* Filtrado y orden                                                    */
/* ------------------------------------------------------------------ */

export function severityRank(severity: Severity): number {
  return SEVERITY_META[severity].rank;
}

function compareByDateDesc(a: NewsArticle, b: NewsArticle): number {
  const diff = Date.parse(b.fecha_publicacion) - Date.parse(a.fecha_publicacion);
  if (diff !== 0) return diff;
  const rank = severityRank(resolveSeverity(b)) - severityRank(resolveSeverity(a));
  if (rank !== 0) return rank;
  return a.id.localeCompare(b.id);
}

export function compareBySeverity(a: NewsArticle, b: NewsArticle): number {
  const rank = severityRank(resolveSeverity(b)) - severityRank(resolveSeverity(a));
  if (rank !== 0) return rank;
  return compareByDateDesc(a, b);
}

export function sortArticles(articles: NewsArticle[], sort: SortValue): NewsArticle[] {
  const copy = [...articles];
  copy.sort(sort === "gravedad" ? compareBySeverity : compareByDateDesc);
  return copy;
}

/** Aplica todos los filtros y devuelve una copia ordenada (no muta `articles`). */
export function filterAndSortNews(articles: NewsArticle[], filters: NewsFilters, now: Date): NewsArticle[] {
  const query = filters.q.trim();
  const selectedSeverity = new Set<Severity>(filters.gravedad);

  const matched = articles.filter((article) => {
    if (selectedSeverity.size > 0 && !selectedSeverity.has(resolveSeverity(article))) return false;
    if (filters.pais !== "todos" && article.pais.codigo !== filters.pais) return false;
    if (filters.categoria !== "todas" && article.categoria !== filters.categoria) return false;
    if (filters.fuente !== "todas" && article.fuente !== filters.fuente) return false;
    if (!matchesPeriod(article.fecha_publicacion, filters, now)) return false;
    if (query && !matchesQuery(article, query)) return false;
    return true;
  });

  return sortArticles(matched, filters.orden);
}

/**
 * Elige la noticia principal de la portada:
 * - orden "recientes": la noticia Importante o Crítica más reciente; si no hay, la primera.
 * - orden "gravedad": la de mayor gravedad (y más reciente entre empates).
 */
export function selectLead(sorted: NewsArticle[], sort: SortValue): NewsArticle | null {
  if (sorted.length === 0) return null;
  if (sort === "gravedad") return sorted[0];
  return sorted.find((article) => severityRank(resolveSeverity(article)) >= 3) ?? sorted[0];
}

/* ------------------------------------------------------------------ */
/* Opciones para los selectores                                        */
/* ------------------------------------------------------------------ */

export interface CountryOption {
  codigo: string;
  nombre: string;
  count: number;
}

export interface FilterOptions {
  countries: CountryOption[];
  categories: Array<{ value: Category; count: number }>;
  sources: Array<{ value: string; count: number }>;
  severityCounts: Record<Severity, number>;
}

export function buildFilterOptions(articles: NewsArticle[]): FilterOptions {
  const countryMap = new Map<string, { nombre: string; count: number }>();
  const categoryCounts = new Map<Category, number>();
  const sourceCounts = new Map<string, number>();
  const severityCounts: Record<Severity, number> = { Informativo: 0, Normal: 0, Importante: 0, Crítico: 0 };

  for (const article of articles) {
    severityCounts[resolveSeverity(article)] += 1;

    const existingCountry = countryMap.get(article.pais.codigo);
    if (existingCountry) {
      existingCountry.count += 1;
      if (existingCountry.nombre === article.pais.codigo && article.pais.nombre !== article.pais.codigo) {
        existingCountry.nombre = article.pais.nombre;
      }
    } else {
      countryMap.set(article.pais.codigo, { nombre: article.pais.nombre, count: 1 });
    }

    categoryCounts.set(article.categoria, (categoryCounts.get(article.categoria) ?? 0) + 1);
    sourceCounts.set(article.fuente, (sourceCounts.get(article.fuente) ?? 0) + 1);
  }

  const countries = [...countryMap.entries()]
    .map(([codigo, info]) => ({ codigo, nombre: info.nombre, count: info.count }))
    .sort((a, b) => b.count - a.count || a.nombre.localeCompare(b.nombre, "es"));

  const categories = CATEGORIES.filter((category) => categoryCounts.has(category)).map((category) => ({
    value: category,
    count: categoryCounts.get(category) ?? 0,
  }));

  const sources = [...sourceCounts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value, "es"));

  return { countries, categories, sources, severityCounts };
}

/* ------------------------------------------------------------------ */
/* Estado activo y URL                                                 */
/* ------------------------------------------------------------------ */

/** Número de filtros activos (sin contar el orden, que no oculta noticias). */
export function countActiveFilters(filters: NewsFilters): number {
  let count = 0;
  if (filters.periodo !== "todo") count += 1;
  count += filters.gravedad.length;
  if (filters.pais !== "todos") count += 1;
  if (filters.categoria !== "todas") count += 1;
  if (filters.fuente !== "todas") count += 1;
  if (filters.q.trim()) count += 1;
  return count;
}

export function hasNonDefaultFilters(filters: NewsFilters): boolean {
  return countActiveFilters(filters) > 0 || filters.orden !== "recientes";
}

/** Slugs aceptados en URLs, incluidos los antiguos de `relevancia`. */
const SEVERITY_SLUG_ALIASES: Record<string, Severity> = {
  critico: "Crítico",
  importante: "Importante",
  normal: "Normal",
  informativo: "Informativo",
  // URLs antiguas de relevancia: Crítica→Importante, Alta/Media→Normal, Informativa→Informativo.
  critica: "Importante",
  alta: "Normal",
  media: "Normal",
  informativa: "Informativo",
};

function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

/**
 * Lee los filtros desde la query string. Los valores inválidos se ignoran sin
 * romper la vista; los parámetros ausentes toman su valor por defecto.
 * Parámetros: periodo, fecha, gravedad (acepta `relevancia` por compatibilidad),
 * pais, categoria, fuente, q, orden (acepta `relevancia` como sinónimo de `gravedad`).
 */
export function filtersFromSearchParams(params: URLSearchParams): NewsFilters {
  const filters = createDefaultFilters();

  const rawFecha = (params.get("fecha") ?? "").trim();
  const rawPeriodo = (params.get("periodo") ?? "").trim().toLowerCase();
  if (rawPeriodo && (PERIOD_VALUES as readonly string[]).includes(rawPeriodo)) {
    filters.periodo = rawPeriodo as PeriodValue;
  } else if (!rawPeriodo && isValidDateKey(rawFecha)) {
    filters.periodo = "fecha";
  }
  if (filters.periodo === "fecha") {
    if (isValidDateKey(rawFecha)) filters.fecha = rawFecha;
    else filters.periodo = "todo";
  }

  // `gravedad` es el parámetro actual; `relevancia` se mantiene para enlaces antiguos.
  const rawSeverity = params.get("gravedad") ?? params.get("relevancia") ?? "";
  const selectedSeverities = new Set<Severity>();
  for (const slug of rawSeverity.split(",").map((value) => value.trim().toLowerCase())) {
    const severity = SEVERITY_SLUG_ALIASES[slug];
    if (severity) selectedSeverities.add(severity);
  }
  filters.gravedad = SEVERITY_ORDER_DESC.filter((severity) => selectedSeverities.has(severity));

  const rawPais = (params.get("pais") ?? "").trim().toUpperCase();
  if (rawPais === "GLOBAL" || /^[A-Z]{2}$/.test(rawPais)) filters.pais = rawPais;

  const rawCategoria = (params.get("categoria") ?? "").trim();
  if (isCategory(rawCategoria)) filters.categoria = rawCategoria;
  else {
    const match = CATEGORIES.find((category) => normalizeForSearch(category) === normalizeForSearch(rawCategoria));
    if (match && rawCategoria) filters.categoria = match;
  }

  const rawFuente = (params.get("fuente") ?? "").trim();
  if (rawFuente && rawFuente.length <= 100) filters.fuente = rawFuente;

  const rawQuery = (params.get("q") ?? "").trim();
  if (rawQuery) filters.q = rawQuery.slice(0, 120);

  const rawOrden = (params.get("orden") ?? "").trim().toLowerCase();
  if (rawOrden === "relevancia") filters.orden = "gravedad";
  else if ((SORT_VALUES as readonly string[]).includes(rawOrden)) filters.orden = rawOrden as SortValue;

  return filters;
}

/** Serializa solo los filtros distintos de los valores por defecto para URLs limpias. */
export function filtersToSearchParams(filters: NewsFilters): URLSearchParams {
  const params = new URLSearchParams();

  if (filters.periodo !== "todo") {
    params.set("periodo", filters.periodo);
    if (filters.periodo === "fecha" && isValidDateKey(filters.fecha)) params.set("fecha", filters.fecha);
  }

  const selected = new Set(filters.gravedad);
  const slugs = SEVERITY_ORDER_DESC.filter((severity) => selected.has(severity)).map(
    (severity) => SEVERITY_META[severity].slug,
  );
  if (slugs.length > 0) params.set("gravedad", slugs.join(","));

  if (filters.pais !== "todos") params.set("pais", filters.pais);
  if (filters.categoria !== "todas") params.set("categoria", filters.categoria);
  if (filters.fuente !== "todas") params.set("fuente", filters.fuente);
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.orden !== "recientes") params.set("orden", filters.orden);

  return params;
}

/** Alterna una gravedad en el filtro múltiple manteniendo el orden canónico. */
export function toggleSeverity(selected: Severity[], severity: Severity): Severity[] {
  const next = new Set(selected);
  if (next.has(severity)) next.delete(severity);
  else next.add(severity);
  return SEVERITY_ORDER_DESC.filter((level) => next.has(level));
}
