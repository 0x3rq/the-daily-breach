import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SEVERITY_LEVELS,
  relevanceFromSeverity,
  severityFromRelevance,
  type NewsArticle,
  type Severity,
} from "../src/types/news";
import { resolveSeverity, SEVERITY_META } from "../src/lib/constants";
import {
  buildFilterOptions,
  countActiveFilters,
  createDefaultFilters,
  filterAndSortNews,
  filtersFromSearchParams,
  filtersToSearchParams,
  hasNonDefaultFilters,
  isValidDateKey,
  localDayDifference,
  matchesPeriod,
  matchesQuery,
  selectLead,
  sortArticles,
  toLocalDateKey,
  toggleSeverity,
} from "../src/lib/filters";
import { countryFlag, formatDateTime, formatEditionDate, formatRelativeUpdate, pluralize } from "../src/lib/format";

const NOW = new Date(2026, 11, 23, 12, 0, 0); // 23 dic 2026, 12:00 hora local

function localIso(year: number, month: number, day: number, hour = 10, minute = 0): string {
  return new Date(year, month - 1, day, hour, minute, 0).toISOString();
}

function makeArticle(index: number, overrides: Partial<NewsArticle> = {}): NewsArticle {
  return {
    id: `n_${String(index).padStart(4, "0")}`,
    titulo_es: `Titular de prueba ${index} sobre ciberseguridad`,
    resumen_es: `Resumen de prueba ${index} con el impacto de la noticia.`,
    titulo_original: `Original headline ${index}`,
    url_original: `https://example.com/news/${index}`,
    fuente: "The Hacker News",
    fecha_publicacion: localIso(2026, 12, 22, 10, 0),
    pais: { codigo: "US", nombre: "Estados Unidos" },
    relevancia: "Media",
    categoria: "Vulnerabilidad",
    cve: [],
    fecha_ingesta: localIso(2026, 12, 23, 1, 0),
    ...overrides,
  };
}

describe("fechas locales", () => {
  it("toLocalDateKey usa la fecha local del dispositivo", () => {
    assert.equal(toLocalDateKey(new Date(2026, 11, 23, 0, 5)), "2026-12-23");
    assert.equal(toLocalDateKey(new Date(2026, 0, 1, 23, 59)), "2026-01-01");
  });

  it("valida fechas reales del calendario", () => {
    assert.equal(isValidDateKey("2026-12-23"), true);
    assert.equal(isValidDateKey("2024-02-29"), true);
    assert.equal(isValidDateKey("2026-02-29"), false);
    assert.equal(isValidDateKey("2026-13-01"), false);
    assert.equal(isValidDateKey("23-12-2026"), false);
  });

  it("localDayDifference cuenta días de calendario (0 hoy, 1 ayer)", () => {
    assert.equal(localDayDifference("2026-12-23", NOW), 0);
    assert.equal(localDayDifference("2026-12-22", NOW), 1);
    assert.equal(localDayDifference("2026-12-17", NOW), 6);
    assert.equal(localDayDifference("2026-12-24", NOW), -1);
    assert.equal(localDayDifference("no-es-fecha", NOW), null);
  });
});

describe("matchesPeriod", () => {
  const today = localIso(2026, 12, 23, 0, 5);
  const yesterday = localIso(2026, 12, 22, 23, 55);
  const sixDaysAgo = localIso(2026, 12, 17, 8, 0);
  const sevenDaysAgo = localIso(2026, 12, 16, 23, 59);

  it("todo incluye cualquier fecha", () => {
    assert.equal(matchesPeriod(sevenDaysAgo, { periodo: "todo", fecha: "" }, NOW), true);
  });

  it("hoy y ayer respetan el día local, no UTC", () => {
    assert.equal(matchesPeriod(today, { periodo: "hoy", fecha: "" }, NOW), true);
    assert.equal(matchesPeriod(yesterday, { periodo: "hoy", fecha: "" }, NOW), false);
    assert.equal(matchesPeriod(yesterday, { periodo: "ayer", fecha: "" }, NOW), true);
    assert.equal(matchesPeriod(today, { periodo: "ayer", fecha: "" }, NOW), false);
  });

  it("últimos 7 días incluye hoy y los seis días anteriores", () => {
    const filters = { periodo: "7d" as const, fecha: "" };
    assert.equal(matchesPeriod(today, filters, NOW), true);
    assert.equal(matchesPeriod(sixDaysAgo, filters, NOW), true);
    assert.equal(matchesPeriod(sevenDaysAgo, filters, NOW), false);
    assert.equal(matchesPeriod(localIso(2026, 12, 24, 9, 0), filters, NOW), false);
  });

  it("últimos 30 días incluye hoy y los 29 días anteriores", () => {
    const filters = { periodo: "30d" as const, fecha: "" };
    assert.equal(matchesPeriod(today, filters, NOW), true);
    assert.equal(matchesPeriod(localIso(2026, 11, 24, 0, 5), filters, NOW), true);
    assert.equal(matchesPeriod(localIso(2026, 11, 23, 23, 55), filters, NOW), false);
    assert.equal(matchesPeriod(localIso(2026, 12, 24, 9, 0), filters, NOW), false);
  });

  it("fecha exacta compara la clave local", () => {
    const filters = { periodo: "fecha" as const, fecha: "2026-12-22" };
    assert.equal(matchesPeriod(yesterday, filters, NOW), true);
    assert.equal(matchesPeriod(today, filters, NOW), false);
    assert.equal(matchesPeriod(yesterday, { periodo: "fecha", fecha: "2026-02-30" }, NOW), false);
  });
});

describe("búsqueda", () => {
  const article = makeArticle(1, {
    titulo_es: "Microsoft corrige una vulnerabilidad crítica en Windows",
    resumen_es: "La actualización soluciona un fallo explotado en ataques dirigidos.",
    fuente: "BleepingComputer",
    cve: ["CVE-2026-12345"],
  });

  it("ignora mayúsculas y acentos, y busca en título, resumen, fuente y CVE", () => {
    assert.equal(matchesQuery(article, "VULNERABILIDAD critica"), true);
    assert.equal(matchesQuery(article, "actualizacion"), true);
    assert.equal(matchesQuery(article, "bleepingcomputer"), true);
    assert.equal(matchesQuery(article, "cve-2026-12345"), true);
    assert.equal(matchesQuery(article, "firefox"), false);
  });

  it("varios términos funcionan con AND", () => {
    assert.equal(matchesQuery(article, "microsoft windows"), true);
    assert.equal(matchesQuery(article, "microsoft firefox"), false);
  });
});

describe("escala de gravedad de 4 niveles", () => {
  it("ordena Informativo < Normal < Importante < Crítico", () => {
    assert.deepEqual(SEVERITY_LEVELS, ["Informativo", "Normal", "Importante", "Crítico"]);
    assert.deepEqual(
      SEVERITY_LEVELS.map((level) => SEVERITY_META[level].rank),
      [1, 2, 3, 4],
    );
  });

  it("mapea el histórico por relevancia y conserva la gravedad explícita", () => {
    assert.equal(severityFromRelevance("Crítica"), "Importante");
    assert.equal(severityFromRelevance("Alta"), "Normal");
    assert.equal(severityFromRelevance("Media"), "Normal");
    assert.equal(severityFromRelevance("Informativa"), "Informativo");

    assert.equal(relevanceFromSeverity("Crítico"), "Crítica");
    assert.equal(relevanceFromSeverity("Importante"), "Alta");
    assert.equal(relevanceFromSeverity("Normal"), "Media");
    assert.equal(relevanceFromSeverity("Informativo"), "Informativa");

    assert.equal(resolveSeverity({ relevancia: "Alta", gravedad: "Importante" }), "Importante");
    assert.equal(resolveSeverity({ relevancia: "Crítica" }), "Importante");
  });
});

describe("filterAndSortNews", () => {
  const articles = [
    makeArticle(1, { gravedad: "Normal", fecha_publicacion: localIso(2026, 12, 22, 18, 0), pais: { codigo: "ES", nombre: "España" }, categoria: "Ransomware", fuente: "INCIBE-CERT" }),
    makeArticle(2, { gravedad: "Crítico", fecha_publicacion: localIso(2026, 12, 20, 9, 0), pais: { codigo: "US", nombre: "Estados Unidos" }, categoria: "Vulnerabilidad", fuente: "The Hacker News" }),
    makeArticle(3, { gravedad: "Importante", fecha_publicacion: localIso(2026, 12, 22, 21, 0), pais: { codigo: "US", nombre: "Estados Unidos" }, categoria: "Vulnerabilidad", fuente: "BleepingComputer" }),
    makeArticle(4, { gravedad: "Informativo", fecha_publicacion: localIso(2026, 12, 15, 9, 0), pais: { codigo: "GLOBAL", nombre: "Global" }, categoria: "Regulación", fuente: "The Record" }),
  ];

  it("por defecto ordena por fecha más reciente y no muta el array original", () => {
    const result = filterAndSortNews(articles, createDefaultFilters(), NOW);
    assert.deepEqual(result.map((a) => a.id), ["n_0003", "n_0001", "n_0002", "n_0004"]);
    assert.deepEqual(articles.map((a) => a.id), ["n_0001", "n_0002", "n_0003", "n_0004"]);
  });

  it("ordena por gravedad y desempata por fecha", () => {
    const filters = { ...createDefaultFilters(), orden: "gravedad" as const };
    assert.deepEqual(filterAndSortNews(articles, filters, NOW).map((a) => a.id), ["n_0002", "n_0003", "n_0001", "n_0004"]);
  });

  it("combina gravedad múltiple, país, categoría, fuente, periodo y texto", () => {
    const filters = {
      ...createDefaultFilters(),
      gravedad: ["Crítico", "Importante"] as Severity[],
      pais: "US",
      categoria: "Vulnerabilidad",
      fuente: "BleepingComputer",
      periodo: "hoy" as const,
    };
    // NOW es 23 dic: n_0003 es del 22, así que con "hoy" no debe aparecer.
    assert.equal(filterAndSortNews(articles, filters, NOW).length, 0);

    const withoutPeriod = { ...filters, periodo: "todo" as const };
    assert.deepEqual(filterAndSortNews(articles, withoutPeriod, NOW).map((a) => a.id), ["n_0003"]);

    const normalOnly = { ...createDefaultFilters(), gravedad: ["Normal"] as Severity[] };
    assert.deepEqual(filterAndSortNews(articles, normalOnly, NOW).map((a) => a.id), ["n_0001"]);
  });

  it("selectLead elige la Importante/Crítica más reciente y cae a la primera si no hay", () => {
    const sorted = sortArticles(articles, "recientes");
    assert.equal(selectLead(sorted, "recientes")?.id, "n_0003"); // Importante del 22 21:00 es más reciente que la Crítica del 20
    const onlyLow = sortArticles(articles.filter((a) => resolveSeverity(a) === "Normal" || resolveSeverity(a) === "Informativo"), "recientes");
    assert.equal(selectLead(onlyLow, "recientes")?.id, "n_0001");
    assert.equal(selectLead([], "recientes"), null);
    const bySeverity = sortArticles(articles, "gravedad");
    assert.equal(selectLead(bySeverity, "gravedad")?.id, "n_0002");
  });
});

describe("URL persistente", () => {
  it("los filtros por defecto generan una URL vacía y hacen round-trip", () => {
    const defaults = createDefaultFilters();
    assert.equal(filtersToSearchParams(defaults).toString(), "");
    assert.deepEqual(filtersFromSearchParams(new URLSearchParams("")), defaults);
  });

  it("serializa y recupera todos los filtros", () => {
    const filters = {
      periodo: "fecha" as const,
      fecha: "2026-12-22",
      gravedad: ["Crítico", "Importante", "Normal"] as Severity[],
      pais: "US",
      categoria: "Brecha de datos",
      fuente: "The Hacker News",
      q: "zero-day windows",
      orden: "gravedad" as const,
    };
    const params = filtersToSearchParams(filters);
    assert.equal(params.get("periodo"), "fecha");
    assert.equal(params.get("fecha"), "2026-12-22");
    assert.equal(params.get("gravedad"), "critico,importante,normal");
    assert.equal(params.get("pais"), "US");
    assert.equal(params.get("categoria"), "Brecha de datos");
    assert.equal(params.get("fuente"), "The Hacker News");
    assert.equal(params.get("q"), "zero-day windows");
    assert.equal(params.get("orden"), "gravedad");
    assert.deepEqual(filtersFromSearchParams(new URLSearchParams(params.toString())), filters);
  });

  it("tolera parámetros inválidos y deduce fecha exacta si solo llega fecha", () => {
    const inferred = filtersFromSearchParams(new URLSearchParams("fecha=2026-12-22"));
    assert.equal(inferred.periodo, "fecha");
    assert.equal(inferred.fecha, "2026-12-22");

    const invalid = filtersFromSearchParams(
      new URLSearchParams("periodo=fecha&fecha=2026-99-99&gravedad=importante,inexistente&pais=USA&categoria=Inventada&orden=aleatorio"),
    );
    assert.equal(invalid.periodo, "todo");
    assert.equal(invalid.fecha, "");
    assert.deepEqual(invalid.gravedad, ["Importante"]);
    assert.equal(invalid.pais, "todos");
    assert.equal(invalid.categoria, "todas");
    assert.equal(invalid.orden, "recientes");
  });

  it("mantiene compatibilidad con URLs antiguas de relevancia", () => {
    const legacy = filtersFromSearchParams(new URLSearchParams("relevancia=critica,alta,media,informativa&orden=relevancia"));
    assert.deepEqual(legacy.gravedad, ["Importante", "Normal", "Informativo"]);
    assert.equal(legacy.orden, "gravedad");

    const legacyCritico = filtersFromSearchParams(new URLSearchParams("gravedad=critico"));
    assert.deepEqual(legacyCritico.gravedad, ["Crítico"]);
  });

  it("cuenta filtros activos y detecta estado no por defecto", () => {
    const defaults = createDefaultFilters();
    assert.equal(countActiveFilters(defaults), 0);
    assert.equal(hasNonDefaultFilters(defaults), false);

    const filters = { ...defaults, gravedad: ["Crítico", "Importante"] as Severity[], q: "  cisa ", pais: "US", periodo: "7d" as const };
    assert.equal(countActiveFilters(filters), 5);
    assert.equal(hasNonDefaultFilters(filters), true);
    assert.equal(hasNonDefaultFilters({ ...defaults, orden: "gravedad" }), true);
  });

  it("toggleSeverity añade/quita y conserva el orden canónico", () => {
    assert.deepEqual(toggleSeverity([], "Importante"), ["Importante"]);
    assert.deepEqual(toggleSeverity(["Importante"], "Crítico"), ["Crítico", "Importante"]);
    assert.deepEqual(toggleSeverity(["Importante"], "Normal"), ["Importante", "Normal"]);
    assert.deepEqual(toggleSeverity(["Crítico", "Importante", "Normal"], "Importante"), ["Crítico", "Normal"]);
  });
});

describe("opciones de filtro", () => {
  it("cuenta países, categorías, fuentes y gravedades", () => {
    const options = buildFilterOptions([
      makeArticle(1, { pais: { codigo: "US", nombre: "Estados Unidos" }, fuente: "The Hacker News", gravedad: "Crítico" }),
      makeArticle(2, { pais: { codigo: "US", nombre: "Estados Unidos" }, fuente: "BleepingComputer", gravedad: "Normal" }),
      makeArticle(3, { pais: { codigo: "ES", nombre: "España" }, fuente: "The Hacker News", categoria: "Ransomware", gravedad: "Crítico" }),
      makeArticle(4, { pais: { codigo: "GLOBAL", nombre: "Global" }, fuente: "The Record", categoria: "Regulación", gravedad: "Informativo" }),
      makeArticle(5, { pais: { codigo: "GLOBAL", nombre: "Global" }, fuente: "The Record", categoria: "Regulación", gravedad: "Importante" }),
    ]);
    assert.deepEqual(options.countries, [
      { codigo: "US", nombre: "Estados Unidos", count: 2 },
      { codigo: "GLOBAL", nombre: "Global", count: 2 },
      { codigo: "ES", nombre: "España", count: 1 },
    ]);
    assert.deepEqual(options.sources, [
      { value: "BleepingComputer", count: 1 },
      { value: "The Hacker News", count: 2 },
      { value: "The Record", count: 2 },
    ]);
    assert.deepEqual(options.severityCounts, { Informativo: 1, Normal: 1, Importante: 1, Crítico: 2 });
    assert.deepEqual(options.categories.map((c) => c.value), ["Vulnerabilidad", "Ransomware", "Regulación"]);
  });
});

describe("formato", () => {
  it("formatea fecha y hora en español con zona horaria explícita", () => {
    assert.equal(formatDateTime("2026-12-22T23:35:00.000Z", "UTC"), "22 dic 2026 · 23:35");
    assert.equal(formatDateTime("2026-12-22T23:35:00.000Z", "Europe/Madrid"), "23 dic 2026 · 00:35");
    assert.equal(formatDateTime("fecha-invalida", "UTC"), "Fecha desconocida");
  });

  it("formatea la fecha de edición con inicial mayúscula", () => {
    const text = formatEditionDate(new Date("2026-12-23T12:00:00.000Z"), "UTC");
    assert.match(text, /^Miércoles, 23 de diciembre de 2026$/);
  });

  it("calcula el indicador relativo de actualización", () => {
    const now = new Date("2026-12-23T01:11:00.000Z");
    assert.equal(formatRelativeUpdate("2026-12-23T01:00:00.000Z", now), "Actualizado hace 11 min");
    assert.equal(formatRelativeUpdate("2026-12-23T01:10:30.000Z", now), "Actualizado hace menos de 1 min");
    assert.equal(formatRelativeUpdate("2026-12-22T23:06:00.000Z", now), "Actualizado hace 2 h 5 min");
    assert.equal(formatRelativeUpdate("2026-12-21T01:00:00.000Z", now), "Actualizado hace 2 días");
    assert.equal(formatRelativeUpdate("2026-12-23T02:00:00.000Z", now), "Actualizado hace menos de 1 min");
  });

  it("genera banderas y plurales", () => {
    assert.equal(countryFlag("ES"), "🇪🇸");
    assert.equal(countryFlag("GLOBAL"), "🌐");
    assert.equal(countryFlag("xx"), "🏳️");
    assert.equal(pluralize(1, "noticia", "noticias"), "1 noticia");
    assert.equal(pluralize(3, "noticia", "noticias"), "3 noticias");
  });
});
