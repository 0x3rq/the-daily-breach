import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  articleId,
  DedupeIndex,
  normalizeTitle,
  normalizeUrl,
  titleSimilarity,
  titleTokens,
} from "../scripts/lib/dedupe";

describe("normalizeUrl", () => {
  it("unifica esquema, www, barra final, fragmento y parámetros de tracking", () => {
    const a = "http://WWW.Example.com:80/path/?utm_source=newsletter&b=2&a=1&fbclid=xyz#comments";
    const b = "https://example.com/path?a=1&b=2";
    assert.equal(normalizeUrl(a), b);
    assert.equal(normalizeUrl(b), b);
  });

  it("elimina la variante AMP y ordena los parámetros relevantes", () => {
    assert.equal(
      normalizeUrl("https://www.example.com/news/story/amp/?z=9&a=1"),
      "https://example.com/news/story?a=1&z=9",
    );
  });

  it("no rompe con URLs inválidas y conserva parámetros con significado", () => {
    assert.equal(normalizeUrl("  https://example.com/item?id=42&utm_medium=social  "), "https://example.com/item?id=42");
    assert.equal(normalizeUrl("no-es-una-url/"), "no-es-una-url");
  });
});

describe("normalizeTitle y tokens", () => {
  it("quita acentos, puntuación y sufijo del medio", () => {
    assert.equal(normalizeTitle("CISA añade dos fallos críticos | The Hacker News"), "cisa anade dos fallos criticos");
    assert.equal(normalizeTitle("Microsoft patches zero-day - BleepingComputer"), "microsoft patches zero day");
  });

  it("une plurales y variantes verbales habituales", () => {
    const tokens = titleTokens("Services patched, vulnerabilities exploited and charges filed");
    assert.ok(tokens.has("service"));
    assert.ok(tokens.has("patch"));
    assert.ok(tokens.has("vulnerability"));
    assert.ok(tokens.has("exploit"));
    assert.ok(tokens.has("charge"));
  });

  it("normaliza números en palabras para poder compararlos", () => {
    const a = titleTokens("Google fixes two Chrome zero-days");
    const b = titleTokens("Google fixes 2 Chrome zero-days");
    assert.deepEqual([...a].sort(), [...b].sort());
  });

  it("la similitud de Jaccard es 0 con titulares sin tokens en común", () => {
    assert.equal(titleSimilarity("Apple patches iOS zero-day", "CISA adds known exploited vulnerabilities"), 0);
    assert.ok(titleSimilarity("Microsoft fixes critical Windows zero-day", "Microsoft fixes critical Windows zero-day flaw") > 0.6);
  });
});

describe("articleId", () => {
  it("es estable ante parámetros de seguimiento y distinto entre URLs", () => {
    const a = articleId("https://example.com/a?utm_source=x");
    const b = articleId("https://www.example.com/a/");
    const c = articleId("https://example.com/b");
    assert.equal(a, b);
    assert.match(a, /^n_[0-9a-f]{16}$/);
    assert.notEqual(a, c);
  });
});

describe("DedupeIndex", () => {
  it("detecta duplicados por URL normalizada", () => {
    const index = new DedupeIndex([{ url: "https://example.com/story?utm_source=rss", title: "Original headline here" }]);
    assert.equal(index.hasUrl("http://www.example.com/story/"), true);
    assert.equal(index.isDuplicate("https://example.com/story/?utm_campaign=hourly", "Different headline entirely"), true);
  });

  it("ignora las noticias de muestra al construir el índice", () => {
    const index = new DedupeIndex([
      { url: "https://example.com/demo", title: "Ransomware paraliza los sistemas de NovaPay", demo: true },
    ]);
    assert.equal(index.hasUrl("https://example.com/demo"), false);
    assert.equal(index.findSimilarTitle("Ransomware paraliza los sistemas de NovaPay"), false);
  });

  it("fusiona paráfrasis claras del mismo hecho (regla de contención)", () => {
    const index = new DedupeIndex();
    index.add("https://a.example/1", "Microsoft Patches Critical Windows Zero-Day");
    assert.equal(index.findSimilarTitle("Microsoft fixes critical Windows zero-day flaw"), true);

    const index2 = new DedupeIndex();
    index2.add("https://a.example/2", "Ivanti shuts down ITSM cloud services after AI-driven cyberattack");
    assert.equal(index2.findSimilarTitle("Ivanti Halts ITSM Cloud in Response to AI-Assisted Cyberattack"), true);
  });

  it("no fusiona noticias sobre productos distintos aunque compartan verbo y marca", () => {
    const index = new DedupeIndex();
    index.add("https://a.example/3", "Microsoft Patches Critical Windows Flaw");
    assert.equal(index.findSimilarTitle("Microsoft Patches Critical Exchange Flaw"), false);
    assert.equal(index.findSimilarTitle("Microsoft Patches Critical Azure Flaw"), false);

    const index2 = new DedupeIndex();
    index2.add("https://a.example/4", "Ivanti patches critical flaw in Connect Secure");
    assert.equal(index2.findSimilarTitle("Ivanti patches critical flaw in Policy Secure"), false);
  });

  it("no fusiona avisos consecutivos de CISA con cantidades distintas", () => {
    const index = new DedupeIndex();
    index.add("https://a.example/5", "CISA Adds Two Known Exploited Vulnerabilities to Catalog");
    assert.equal(index.findSimilarTitle("CISA Adds Three Known Exploited Vulnerabilities to Catalog"), false);
    // La misma cantidad escrita con cifra sí es el mismo aviso.
    assert.equal(index.findSimilarTitle("CISA adds 2 known exploited vulnerabilities to catalog"), true);
  });

  it("no fusiona titulares que citan CVEs diferentes", () => {
    const index = new DedupeIndex();
    index.add("https://a.example/6", "CISA warns of critical Ivanti flaw CVE-2026-1111 exploited in attacks");
    assert.equal(index.findSimilarTitle("CISA warns of critical Ivanti flaw CVE-2026-2222 exploited in attacks"), false);
    assert.equal(index.findSimilarTitle("CISA warns of critical Ivanti flaw CVE-2026-1111 exploited in attacks"), true);
  });
});
