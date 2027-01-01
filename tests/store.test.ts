import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import type { NewsArticle, NewsData } from "../src/types/news";
import { mergeArticles, readStore, StoreError, writeStoreAtomic } from "../scripts/lib/store";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "daily-breach-test-"));
  tempDirs.push(dir);
  return dir;
}

function makeArticle(overrides: Partial<NewsArticle> = {}): NewsArticle {
  return {
    id: "n_aaaaaaaaaaaaaaaa",
    titulo_es: "Titular de prueba en español",
    resumen_es: "Primera frase del resumen. Segunda frase con el impacto. Tercera frase de contexto.",
    titulo_original: "Test headline in English",
    url_original: "https://example.com/news/test",
    fuente: "The Hacker News",
    fecha_publicacion: "2026-12-22T10:00:00.000Z",
    pais: { codigo: "US", nombre: "Estados Unidos" },
    relevancia: "Alta",
    categoria: "Vulnerabilidad",
    cve: ["CVE-2026-12345"],
    fecha_ingesta: "2026-12-22T11:00:00.000Z",
    ...overrides,
  };
}

function storeWith(articles: NewsArticle[], esDemo = false): NewsData {
  return { version: 1, lastUpdated: "2026-12-22T11:00:00.000Z", esDemo, articles };
}

describe("mergeArticles", () => {
  it("no modifica nada si no hay noticias nuevas", () => {
    const demo = makeArticle({ id: "demo-1", demo: true });
    const store = storeWith([demo], true);
    const result = mergeArticles(store, [], new Date("2026-12-23T00:00:00Z"));
    assert.equal(result.changed, false);
    assert.equal(result.data, store);
    assert.equal(result.added.length, 0);
  });

  it("conserva el histórico anterior, añade las nuevas y ordena por fecha", () => {
    const old = makeArticle({ id: "n_old", url_original: "https://example.com/old", fecha_publicacion: "2026-12-20T08:00:00.000Z" });
    const fresh = makeArticle({ id: "n_new", url_original: "https://example.com/new", fecha_publicacion: "2026-12-22T12:00:00.000Z" });
    const store = storeWith([old]);
    const now = new Date("2026-12-23T01:00:00.000Z");

    const result = mergeArticles(store, [fresh], now);
    assert.equal(result.changed, true);
    assert.equal(result.added.length, 1);
    assert.equal(result.data.lastUpdated, now.toISOString());
    assert.deepEqual(result.data.articles.map((article) => article.id), ["n_new", "n_old"]);
    assert.equal(result.data.esDemo, false);
  });

  it("retira las noticias de muestra cuando llega la primera noticia real", () => {
    const demo1 = makeArticle({ id: "demo-1", url_original: "https://example.com/demo-1", demo: true });
    const demo2 = makeArticle({ id: "demo-2", url_original: "https://example.com/demo-2", demo: true });
    const real = makeArticle({ id: "n_real", url_original: "https://example.com/real" });

    const result = mergeArticles(storeWith([demo1, demo2], true), [real], new Date("2026-12-23T01:00:00.000Z"));
    assert.equal(result.removedDemo, 2);
    assert.deepEqual(result.data.articles.map((article) => article.id), ["n_real"]);
    assert.equal(result.data.esDemo, false);
  });

  it("descarta duplicados por id o por URL normalizada", () => {
    const old = makeArticle({ id: "n_old", url_original: "https://example.com/story?utm_source=rss" });
    const store = storeWith([old]);
    const duplicateById = makeArticle({ id: "n_old", url_original: "https://example.com/other" });
    const duplicateByUrl = makeArticle({
      id: "n_other",
      url_original: "http://www.example.com/story/",
      titulo_original: "Different headline",
    });

    const result = mergeArticles(store, [duplicateById, duplicateByUrl], new Date("2026-12-23T01:00:00.000Z"));
    assert.equal(result.changed, false);
    assert.equal(result.added.length, 0);
    assert.equal(result.data.articles.length, 1);
  });

  it("retira las noticias reales que superan RETENTION_DAYS y conserva las recientes", () => {
    const expired = makeArticle({
      id: "n_old",
      url_original: "https://example.com/old",
      fecha_publicacion: "2026-11-01T10:00:00.000Z",
    });
    const fresh = makeArticle({
      id: "n_fresh",
      url_original: "https://example.com/fresh",
      fecha_publicacion: "2026-12-10T10:00:00.000Z",
    });
    const store = storeWith([expired, fresh]);
    const now = new Date("2026-12-23T01:00:00.000Z");

    const result = mergeArticles(store, [], now, { retentionDays: 30 });
    assert.equal(result.changed, true);
    assert.equal(result.removedExpired, 1);
    assert.deepEqual(result.data.articles.map((article) => article.id), ["n_fresh"]);
    assert.equal(result.data.lastUpdated, now.toISOString());
  });

  it("por defecto conserva un año de histórico, no caduca fechas futuras ni demo, y retira lo anterior al año", () => {
    const withinYear = makeArticle({
      id: "n_300d",
      url_original: "https://example.com/300d",
      fecha_publicacion: "2026-02-26T01:00:00.000Z",
    });
    const future = makeArticle({
      id: "n_future",
      url_original: "https://example.com/future",
      fecha_publicacion: "2027-02-09T16:00:00.000Z",
    });
    const demo = makeArticle({ id: "demo-1", url_original: "https://example.com/demo", demo: true });
    const now = new Date("2026-12-23T01:00:00.000Z");

    const unchanged = mergeArticles(storeWith([withinYear, future]), [], now);
    assert.equal(unchanged.changed, false);

    const withDemo = mergeArticles(storeWith([demo], true), [], now);
    assert.equal(withDemo.changed, false);
    assert.equal(withDemo.data.articles.length, 1);

    const expired = makeArticle({
      id: "n_366d",
      url_original: "https://example.com/366d",
      fecha_publicacion: "2025-12-22T00:00:00.000Z",
    });
    const pruned = mergeArticles(storeWith([expired]), [], now);
    assert.equal(pruned.changed, true);
    assert.equal(pruned.removedExpired, 1);
    assert.equal(pruned.data.articles.length, 0);
  });

  it("rechaza noticias nuevas con esquema inválido o marcadas como demo", () => {
    const store = storeWith([]);
    assert.throws(
      () => mergeArticles(store, [makeArticle({ url_original: "javascript:alert(1)" })]),
      StoreError,
    );
    assert.throws(() => mergeArticles(store, [makeArticle({ demo: true })]), StoreError);
  });

  it("no vuelve a añadir una cobertura cuya URL ya está en las fuentes de otra noticia", () => {
    const grouped = makeArticle({
      id: "n_grouped",
      url_original: "https://example.com/a",
      fuentes: [
        { medio: "A", url: "https://example.com/a", principal: true },
        { medio: "B", url: "https://example.com/b", principal: false },
      ],
    });
    const duplicate = makeArticle({ id: "n_b", url_original: "https://example.com/b" });

    const result = mergeArticles(storeWith([grouped]), [duplicate], new Date("2026-12-23T01:00:00.000Z"));
    assert.equal(result.changed, false);
    assert.equal(result.added.length, 0);
    assert.equal(result.data.articles.length, 1);
  });

  it("amplía las fuentes de una noticia existente con coberturas nuevas sin duplicarlas", () => {
    const existing = makeArticle({ id: "n_old", url_original: "https://example.com/old" });
    const store = storeWith([existing]);
    const addition = {
      articleId: existing.id,
      medio: "BleepingComputer",
      url: "https://example.com/coverage",
      titular_original: "Same incident, another outlet",
    };
    const now = new Date("2026-12-23T01:00:00.000Z");

    const first = mergeArticles(store, [], now, { sourceAdditions: [addition, addition] });
    assert.equal(first.changed, true);
    assert.equal(first.sourcesAdded, 1);
    assert.equal(first.data.articles.length, 1);
    const fuentes = first.data.articles[0].fuentes ?? [];
    assert.equal(fuentes.length, 2);
    assert.equal(fuentes[0].principal, true);
    assert.equal(fuentes[1].url, addition.url);
    assert.equal(fuentes[1].principal, false);

    const second = mergeArticles(first.data, [], now, { sourceAdditions: [addition] });
    assert.equal(second.changed, false);
    assert.equal(second.sourcesAdded, 0);
  });
});

describe("readStore / writeStoreAtomic", () => {
  it("escribe de forma atómica, crea directorios y vuelve a leer el mismo contenido", async () => {
    const dir = await tempDir();
    const file = path.join(dir, "data", "news.json");
    const data = storeWith([makeArticle()], false);

    await writeStoreAtomic(file, data);
    const raw = await fs.readFile(file, "utf8");
    assert.ok(raw.endsWith("\n"));
    const readBack = await readStore(file);
    assert.deepEqual(readBack, data);

    const files = await fs.readdir(path.dirname(file));
    assert.deepEqual(files, ["news.json"]);
  });

  it("devuelve null si el archivo no existe", async () => {
    const dir = await tempDir();
    assert.equal(await readStore(path.join(dir, "no-existe.json")), null);
  });

  it("lanza StoreError si el JSON está corrupto o la estructura no es válida (no sobrescribe)", async () => {
    const dir = await tempDir();
    const corrupt = path.join(dir, "corrupt.json");
    await fs.writeFile(corrupt, "{ esto no es json", "utf8");
    await assert.rejects(readStore(corrupt), StoreError);

    const invalid = path.join(dir, "invalid.json");
    await fs.writeFile(invalid, JSON.stringify({ version: 1, articles: "no" }), "utf8");
    await assert.rejects(readStore(invalid), StoreError);
  });
});
