import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { NewsArticle, Relevance } from "../src/types/news";
import { getArticleSources, getOtherSources } from "../src/lib/coverage";
import { buildWidgetPayload, selectWidgetStories, WIDGET_TOP_LIMIT } from "../src/lib/widget";

function article(index: number, overrides: Partial<NewsArticle> = {}): NewsArticle {
  return {
    id: `n_${String(index).padStart(4, "0")}`,
    titulo_es: `Noticia ${index}`,
    resumen_es: `Resumen ${index}`,
    titulo_original: `Headline ${index}`,
    url_original: `https://example.com/${index}`,
    fuente: "The Hacker News",
    fecha_publicacion: "2026-12-23T10:00:00.000Z",
    pais: { codigo: "ES", nombre: "España" },
    relevancia: "Media",
    categoria: "Vulnerabilidad",
    cve: [],
    fecha_ingesta: "2026-12-23T11:00:00.000Z",
    ...overrides,
  };
}

const NOW = new Date("2026-12-24T06:00:00.000Z");

describe("fuentes de un incidente agrupado", () => {
  it("coloca la fuente principal primero y elimina duplicados por URL", () => {
    const grouped = article(1, {
      fuente: "The Hacker News",
      url_original: "https://example.com/primary",
      titulo_original: "Primary headline",
      fuentes: [
        { medio: "BleepingComputer", url: "https://example.com/other", principal: false },
        { medio: "The Hacker News", url: "https://example.com/primary/", principal: true },
        { medio: "Duplicado", url: "https://example.com/other#top", principal: false },
      ],
    });

    const sources = getArticleSources(grouped);
    assert.equal(sources.length, 2);
    assert.equal(sources[0].medio, "The Hacker News");
    assert.equal(sources[0].principal, true);
    assert.equal(sources[1].medio, "BleepingComputer");
    assert.equal(sources[1].principal, false);
    assert.deepEqual(getOtherSources(grouped).map((source) => source.medio), ["BleepingComputer"]);
  });

  it("trata las noticias históricas sin fuentes como una única cobertura", () => {
    const legacy = article(2);
    const sources = getArticleSources(legacy);
    assert.equal(sources.length, 1);
    assert.equal(sources[0].url, legacy.url_original);
    assert.deepEqual(getOtherSources(legacy), []);
  });
});

describe("widget diario de Android", () => {
  it("elige como máximo 5 noticias, las más relevantes de las últimas 24 h", () => {
    const articles: NewsArticle[] = [
      article(1, { relevancia: "Media", fecha_publicacion: "2026-12-24T05:00:00.000Z" }),
      article(2, { relevancia: "Crítica", fecha_publicacion: "2026-12-23T08:00:00.000Z" }),
      article(3, { relevancia: "Alta", fecha_publicacion: "2026-12-24T01:00:00.000Z" }),
      article(4, { relevancia: "Informativa", fecha_publicacion: "2026-12-23T20:00:00.000Z" }),
      article(5, { relevancia: "Crítica", fecha_publicacion: "2026-12-23T12:00:00.000Z" }),
      article(6, { relevancia: "Alta", fecha_publicacion: "2026-12-23T23:59:00.000Z" }),
      article(7, { relevancia: "Crítica", fecha_publicacion: "2026-12-20T12:00:00.000Z" }),
    ];

    const picked = selectWidgetStories(articles, NOW);
    assert.equal(picked.length, WIDGET_TOP_LIMIT);
    // Primero las Crítica recientes (más nueva antes), luego las Alta recientes.
    assert.deepEqual(picked.map((item) => item.id), ["n_0005", "n_0002", "n_0003", "n_0006", "n_0001"]);
  });

  it("completa con noticias anteriores si en las últimas 24 h no hay 5", () => {
    const articles: NewsArticle[] = [
      article(1, { relevancia: "Informativa", fecha_publicacion: "2026-12-24T04:00:00.000Z" }),
      article(2, { relevancia: "Crítica", fecha_publicacion: "2026-12-20T12:00:00.000Z" }),
      article(3, { relevancia: "Alta", fecha_publicacion: "2026-12-19T12:00:00.000Z" }),
      article(4, { relevancia: "Media", fecha_publicacion: "2026-12-18T12:00:00.000Z" }),
      article(5, { relevancia: "Informativa", fecha_publicacion: "2026-12-17T12:00:00.000Z" }),
    ];

    const picked = selectWidgetStories(articles, NOW);
    assert.equal(picked.length, 5);
    assert.equal(picked[0].id, "n_0002"); // la Crítica antigua pasa por delante de la Informativa de hoy
    assert.ok(picked.some((item) => item.id === "n_0001"));
  });

  it("ignora fechas futuras y nunca repite noticias", () => {
    const articles: NewsArticle[] = [
      article(1, { relevancia: "Crítica", fecha_publicacion: "2027-02-09T16:00:00.000Z" }),
      article(2, { relevancia: "Crítica", fecha_publicacion: "2026-12-24T05:00:00.000Z" }),
      article(3, { relevancia: "Alta", fecha_publicacion: "2026-12-24T04:00:00.000Z" }),
    ];

    const picked = selectWidgetStories(articles, NOW);
    assert.deepEqual(picked.map((item) => item.id), ["n_0002", "n_0003"]);
  });

  it("no repite el mismo incidente en el top 5 aunque haya noticias duplicadas en el histórico", () => {
    const articles: NewsArticle[] = [
      article(1, {
        relevancia: "Crítica",
        fecha_publicacion: "2026-12-24T05:00:00.000Z",
        titulo_es: "Brecha masiva en Acme",
        fuentes: [
          { medio: "The Hacker News", url: "https://example.com/1", principal: true },
          { medio: "BleepingComputer", url: "https://example.com/shared", principal: false },
        ],
      }),
      article(2, {
        relevancia: "Alta",
        fecha_publicacion: "2026-12-24T04:00:00.000Z",
        titulo_es: "Otra cobertura de la brecha",
        url_original: "https://example.com/shared",
      }),
      article(3, {
        relevancia: "Alta",
        fecha_publicacion: "2026-12-24T03:00:00.000Z",
        titulo_es: "Brecha masiva en Acme",
        url_original: "https://example.com/otra",
      }),
      article(4, {
        relevancia: "Media",
        fecha_publicacion: "2026-12-24T02:00:00.000Z",
        titulo_es: "Noticia distinta",
      }),
    ];

    const picked = selectWidgetStories(articles, NOW);
    assert.deepEqual(picked.map((item) => item.id), ["n_0001", "n_0004"]);
  });

  it("ordena con la escala de 4 niveles: Crítico > Importante > Normal > Informativo", () => {
    const articles: NewsArticle[] = [
      article(1, { gravedad: "Importante", fecha_publicacion: "2026-12-24T05:00:00.000Z" }),
      article(2, { gravedad: "Crítico", fecha_publicacion: "2026-12-24T04:00:00.000Z" }),
      article(3, { gravedad: "Informativo", fecha_publicacion: "2026-12-24T03:00:00.000Z" }),
      article(4, { gravedad: "Normal", fecha_publicacion: "2026-12-24T02:00:00.000Z" }),
      article(5, { gravedad: "Normal", fecha_publicacion: "2026-12-24T01:00:00.000Z" }),
    ];

    const picked = selectWidgetStories(articles, NOW);
    assert.deepEqual(picked.map((item) => item.id), ["n_0002", "n_0001", "n_0004", "n_0005", "n_0003"]);
  });

  it("genera enlaces profundos a la portada con el id de la noticia", () => {
    const payload = buildWidgetPayload([article(1, { relevancia: "Crítica", fecha_publicacion: "2026-12-24T05:00:00.000Z" })], {
      now: NOW,
      editionUpdatedAt: "2026-12-24T05:30:00.000Z",
      siteOrigin: "https://0x3rq.github.io/",
      basePath: "/the-daily-breach/",
    });

    assert.equal(payload.items.length, 1);
    assert.equal(payload.items[0].url, "https://0x3rq.github.io/the-daily-breach/?noticia=n_0001");
    assert.equal(payload.editionUpdatedAt, "2026-12-24T05:30:00.000Z");
    assert.equal(payload.limit, 5);
  });
});
