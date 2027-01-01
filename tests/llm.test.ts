import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FeedArticle } from "../src/types/news";
import { ConfigError, loadConfig, type IngestConfig } from "../scripts/lib/config";
import { callLlm, LlmApiError, summarizeArticles, type ProcessedItem } from "../scripts/lib/llm";
import { extractJsonPayload, LlmResponseError, parseLlmResponse, toNewsArticle } from "../scripts/lib/schemas";

function makeConfig(env: Record<string, string> = {}): IngestConfig {
  return loadConfig({
    env: {
      LLM_API_KEY: "test-key",
      LLM_BATCH_SIZE: "2",
      LLM_MAX_RETRIES: "2",
      LLM_RETRY_BASE_DELAY_MS: "1",
      LLM_MAX_RETRY_DELAY_MS: "10",
      ...env,
    },
    cwd: "C:/tmp/daily-breach-test",
  });
}

function makeArticle(index: number): FeedArticle {
  return {
    id: `n_000000000000000${index}`,
    titulo_original: `Original test headline number ${index} about a critical flaw`,
    url_original: `https://example.com/news/${index}`,
    fuente: "The Hacker News",
    fecha_publicacion: "2026-12-22T12:00:00.000Z",
    extracto_original: "A short excerpt describing the incident.",
  };
}

function aiItem(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    titulo_es: "Titular de prueba en español",
    resumen_es: "Primera frase con el hecho. Segunda frase sobre los afectados y el impacto. Tercera frase de contexto.",
    pais: { codigo: "US", nombre: "Estados Unidos" },
    relevancia: "Alta",
    categoria: "Vulnerabilidad",
    cve: [],
    ...overrides,
  };
}

function geminiOk(payload: unknown): Response {
  return new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text: typeof payload === "string" ? payload : JSON.stringify(payload) }] }, finishReason: "STOP" }] }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function userTextFromInit(init?: RequestInit): string {
  const body = JSON.parse(String(init?.body ?? "{}")) as {
    contents?: Array<{ parts?: Array<{ text?: string }> }>;
    messages?: Array<{ role?: string; content?: string }>;
  };
  if (body.contents?.[0]?.parts?.[0]?.text) return body.contents[0].parts[0].text;
  return body.messages?.find((message) => message.role === "user")?.content ?? "";
}

function idsFromUserText(text: string): string[] {
  return [...text.matchAll(/"id": "([^"]+)"/g)].map((match) => match[1]);
}

describe("parseLlmResponse y validación estricta", () => {
  it("acepta JSON con vallas Markdown y normaliza variantes equivalentes", () => {
    const raw = "```json\n" + JSON.stringify({
      items: [
        aiItem("n_1", {
          titulo_es: "  Un titular   con espacios  ",
          relevancia: "critica",
          categoria: "regulacion",
          pais: { codigo: "global", nombre: "Mundial" },
          cve: ["cve-2026-1234", "CVE-2026-1234", "no-es-cve", "CVE-2025-99999"],
        }),
      ],
    }) + "\n```";

    const parsed = parseLlmResponse(raw);
    assert.equal(parsed.invalidItems, 0);
    assert.equal(parsed.items.length, 1);
    const item = parsed.items[0];
    assert.equal(item.titulo_es, "Un titular con espacios");
    // Sin gravedad explícita se deduce del histórico: Crítica → Importante.
    assert.equal(item.gravedad, "Importante");
    assert.equal(item.relevancia, "Alta");
    assert.equal(item.categoria, "Regulación");
    assert.deepEqual(item.pais, { codigo: "GLOBAL", nombre: "Global" });
    assert.deepEqual(item.cve, ["CVE-2026-1234", "CVE-2025-99999"]);
  });

  it("completa el nombre del país en español a partir del código ISO si falta", () => {
    const parsed = parseLlmResponse(JSON.stringify({ items: [aiItem("n_1", { pais: { codigo: "fr", nombre: "" } })] }));
    assert.deepEqual(parsed.items[0].pais, { codigo: "FR", nombre: "Francia" });
  });

  it("decodifica entidades HTML en los textos devueltos por el modelo", () => {
    const parsed = parseLlmResponse(
      JSON.stringify({
        items: [
          aiItem("n_1", {
            titulo_es: "El Centro Dram&aacute;tico Nacional sufre un incidente inform&aacute;tico",
            resumen_es: "Un an&aacute;lisis retrospectivo se&ntilde;ala los fallos m&aacute;s explotados del &uacute;ltimo a&ntilde;o en Espa&ntilde;a.",
            me_afecta: "Afecta a quienes usen la aplicaci&oacute;n de gesti&oacute;n de entradas.",
            pais: { codigo: "ES", nombre: "Espa&ntilde;a" },
          }),
        ],
      }),
    );
    assert.equal(parsed.items[0].titulo_es, "El Centro Dramático Nacional sufre un incidente informático");
    assert.equal(parsed.items[0].me_afecta, "Afecta a quienes usen la aplicación de gestión de entradas.");
    assert.equal(parsed.items[0].pais.nombre, "España");
    assert.match(parsed.items[0].resumen_es, /análisis retrospectivo señala los fallos más explotados del último año en España/);
  });

  it("no descarta el lote completo si un elemento es inválido", () => {
    const parsed = parseLlmResponse(
      JSON.stringify({
        items: [
          aiItem("n_1"),
          aiItem("n_2", { relevancia: "Altísima" }),
          aiItem("n_3", { resumen_es: "Demasiado corto." }),
          aiItem("n_1", { titulo_es: "Id duplicado en la respuesta" }),
        ],
      }),
    );
    assert.equal(parsed.rawItemCount, 4);
    assert.equal(parsed.items.length, 1);
    assert.equal(parsed.invalidItems, 3);
  });

  it("mapea categorías desconocidas a Otras y rechaza códigos de país inválidos", () => {
    const parsed = parseLlmResponse(
      JSON.stringify({
        items: [
          aiItem("n_1", { categoria: "Phishing" }),
          aiItem("n_2", { pais: { codigo: "USA", nombre: "Estados Unidos" } }),
        ],
      }),
    );
    assert.equal(parsed.items.length, 1);
    assert.equal(parsed.items[0].categoria, "Otras");
    assert.equal(parsed.invalidItems, 1);
  });

  it("rechaza respuestas sin JSON o sin la propiedad items", () => {
    assert.throws(() => parseLlmResponse("Lo siento, no puedo ayudar con eso."), LlmResponseError);
    assert.throws(() => parseLlmResponse('{"result": []}'), LlmResponseError);
    assert.throws(() => extractJsonPayload("   "), LlmResponseError);
  });

  it("completa gravedad, me_afecta y fuentes con valores seguros sin invalidar el elemento", () => {
    const parsed = parseLlmResponse(
      JSON.stringify({
        items: [
          aiItem("n_1", { relevancia: "Crítica" }),
          aiItem("n_2", {
            gravedad: "critico",
            me_afecta: "Corto.",
            fuentes: "n_2, n_3",
          }),
          aiItem("n_3", {
            gravedad: "gravedad inventada",
            me_afecta: "x".repeat(500),
            fuentes: ["n_3", "n_3"],
          }),
        ],
      }),
    );

    assert.equal(parsed.invalidItems, 0);
    assert.equal(parsed.items.length, 3);

    const [first, second, third] = parsed.items;
    assert.equal(first.gravedad, "Importante");
    assert.equal(first.relevancia, "Alta");
    assert.match(first.me_afecta, /asunto relevante/);
    assert.deepEqual(first.fuentes, ["n_1"]);

    assert.equal(second.gravedad, "Crítico");
    // El semáforo manda: la relevancia almacenada queda coherente para el widget.
    assert.equal(second.relevancia, "Crítica");
    assert.match(second.me_afecta, /medidas urgentes/);
    assert.deepEqual(second.fuentes, ["n_2", "n_3"]);

    assert.equal(third.gravedad, "Normal");
    assert.equal(third.relevancia, "Media");
    assert.equal(third.me_afecta.length, 400);
    assert.ok(third.me_afecta.endsWith("…"));
    assert.deepEqual(third.fuentes, ["n_3"]);
  });

  it("acepta los cuatro niveles de gravedad y coherencia la relevancia", () => {
    const parsed = parseLlmResponse(
      JSON.stringify({
        items: [
          aiItem("n_1", { gravedad: "critico" }),
          aiItem("n_2", { gravedad: "Importante" }),
          aiItem("n_3", { gravedad: "normal" }),
          aiItem("n_4", { gravedad: "media" }),
          aiItem("n_5", { gravedad: "Informativo" }),
        ],
      }),
    );

    assert.equal(parsed.invalidItems, 0);
    assert.deepEqual(
      parsed.items.map((item) => [item.gravedad, item.relevancia]),
      [
        ["Crítico", "Crítica"],
        ["Importante", "Alta"],
        ["Normal", "Media"],
        ["Normal", "Media"],
        ["Informativo", "Informativa"],
      ],
    );
    assert.match(parsed.items[2].me_afecta, /seguimiento informativo/);
    assert.match(parsed.items[4].me_afecta, /recomendación práctica/);
  });
});

describe("toNewsArticle", () => {
  it("guarda todas las fuentes del incidente con la principal primero", () => {
    const primary = makeArticle(1);
    const duplicate = makeArticle(2);
    const parsed = parseLlmResponse(
      JSON.stringify({
        items: [
          aiItem(primary.id, {
            fuentes: [primary.id, duplicate.id],
            gravedad: "Crítico",
            me_afecta: "Actualiza el producto afectado cuanto antes.",
          }),
        ],
      }),
    );

    const article = toNewsArticle(primary, parsed.items[0], "2026-12-23T12:00:00.000Z", [duplicate, primary]);
    assert.equal(article.gravedad, "Crítico");
    assert.equal(article.me_afecta, "Actualiza el producto afectado cuanto antes.");
    assert.equal(article.fuentes?.length, 2);
    assert.equal(article.fuentes?.[0].url, primary.url_original);
    assert.equal(article.fuentes?.[0].principal, true);
    assert.equal(article.fuentes?.[1].url, duplicate.url_original);
    assert.equal(article.fuentes?.[1].principal, false);
  });
});

describe("loadConfig", () => {
  it("usa valores por defecto seguros y exige LLM_API_KEY fuera de dry-run", () => {
    assert.throws(() => loadConfig({ env: {}, cwd: "C:/tmp/x" }), ConfigError);
    const config = loadConfig({ env: { LLM_API_KEY: "k" }, cwd: "C:/tmp/x" });
    assert.equal(config.provider, "gemini");
    assert.equal(config.model, "gemini-3.5-flash-lite");
    assert.equal(config.batchSize, 8);
    assert.equal(config.maxNewPerRun, 40);
    assert.equal(config.retentionDays, 365);
    assert.equal(config.dedupeThreshold, 0.75);
    assert.match(config.dataFile.replace(/\\/g, "/"), /C:\/tmp\/x\/data\/news\.json$/);
  });

  it("permite dry-run sin clave y rechaza proveedor o números inválidos", () => {
    const dry = loadConfig({ env: {}, dryRun: true, cwd: "C:/tmp/x" });
    assert.equal(dry.dryRun, true);
    assert.equal(dry.apiKey, "");
    assert.throws(() => loadConfig({ env: { LLM_API_KEY: "k", LLM_PROVIDER: "otro" }, cwd: "C:/tmp/x" }), ConfigError);
    assert.throws(() => loadConfig({ env: { LLM_API_KEY: "k", LLM_BATCH_SIZE: "abc" }, cwd: "C:/tmp/x" }), ConfigError);
    assert.throws(() => loadConfig({ env: { LLM_API_KEY: "k", LLM_BATCH_SIZE: "0" }, cwd: "C:/tmp/x" }), ConfigError);
  });
});

describe("callLlm", () => {
  it("reintenta 429 respetando Retry-After y termina con éxito", async () => {
    const config = makeConfig({ LLM_MAX_RETRIES: "2", LLM_MAX_RETRY_DELAY_MS: "10000" });
    const sleeps: number[] = [];
    const retries: number[] = [];
    let calls = 0;
    const fakeFetch = (async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ error: { message: "Resource exhausted", status: "RESOURCE_EXHAUSTED" } }), {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "2" },
        });
      }
      return geminiOk({ items: [aiItem("n_1")] });
    }) as typeof fetch;

    const text = await callLlm(config, { system: "s", user: "u" }, {
      fetchImpl: fakeFetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      random: () => 0.5,
      onRetry: (info) => retries.push(info.attempt),
    });

    assert.match(text, /items/);
    assert.equal(calls, 2);
    assert.deepEqual(retries, [1]);
    assert.equal(sleeps.length, 1);
    assert.ok(sleeps[0] >= 2000 && sleeps[0] <= 2500, `Retry-After no respetado: ${sleeps[0]}`);
  });

  it("no reintenta errores de autenticación y los marca como fatales", async () => {
    const config = makeConfig({ LLM_MAX_RETRIES: "4" });
    let calls = 0;
    const fakeFetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: { message: "API key not valid" } }), { status: 401 });
    }) as typeof fetch;

    await assert.rejects(
      callLlm(config, { system: "s", user: "u" }, { fetchImpl: fakeFetch, sleep: async () => undefined }),
      (error: unknown) => error instanceof LlmApiError && error.kind === "auth" && error.retryable === false,
    );
    assert.equal(calls, 1);
  });

  it("en OpenAI-compatible reintenta sin response_format si el endpoint lo rechaza", async () => {
    const config = makeConfig({
      LLM_PROVIDER: "openai",
      LLM_MODEL: "gpt-test",
      LLM_BASE_URL: "https://llm.example/v1/",
    });
    const bodies: Array<Record<string, unknown>> = [];
    const urls: string[] = [];
    const authHeaders: string[] = [];
    const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      urls.push(String(url));
      const headers = new Headers(init?.headers);
      authHeaders.push(headers.get("authorization") ?? "");
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      bodies.push(body);
      if (body.response_format) {
        return new Response(JSON.stringify({ error: { message: "Unsupported parameter: response_format" } }), { status: 400 });
      }
      const ids = idsFromUserText(userTextFromInit(init));
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ items: ids.map((id) => aiItem(id)) }) }, finish_reason: "stop" }] }),
        { status: 200 },
      );
    }) as typeof fetch;

    const text = await callLlm(config, { system: "s", user: "u" }, { fetchImpl: fakeFetch, sleep: async () => undefined });
    assert.match(text, /items/);
    assert.equal(bodies.length, 2);
    assert.equal("response_format" in bodies[0], true);
    assert.equal("response_format" in bodies[1], false);
    assert.equal(urls[0], "https://llm.example/v1/chat/completions");
    assert.deepEqual(authHeaders, ["Bearer test-key", "Bearer test-key"]);
  });
});

describe("summarizeArticles", () => {
  it("agrupa en lotes y persiste por lotes en orden", async () => {
    const articles = Array.from({ length: 5 }, (_, index) => makeArticle(index + 1));
    const config = makeConfig({ LLM_BATCH_SIZE: "2" });
    const batchSizes: number[] = [];
    const delivered: ProcessedItem[] = [];
    let calls = 0;
    const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      const ids = idsFromUserText(userTextFromInit(init));
      batchSizes.push(ids.length);
      return geminiOk({ items: ids.map((id) => aiItem(id)) });
    }) as typeof fetch;

    const outcome = await summarizeArticles(articles, config, {
      fetchImpl: fakeFetch,
      sleep: async () => undefined,
      onItems: (items) => {
        delivered.push(...items);
      },
    });

    assert.equal(calls, 3);
    assert.deepEqual(batchSizes, [2, 2, 1]);
    assert.equal(outcome.processed, 5);
    assert.equal(outcome.failed.length, 0);
    assert.equal(outcome.stopReason, null);
    assert.deepEqual(delivered.map((item) => item.input.id), articles.map((article) => article.id));
    assert.equal(delivered[0].ai.titulo_es, "Titular de prueba en español");
  });

  it("agrupa varias noticias del mismo incidente en un solo elemento con todas sus fuentes", async () => {
    const articles = Array.from({ length: 3 }, (_, index) => makeArticle(index + 1));
    const config = makeConfig({ LLM_BATCH_SIZE: "3" });
    const delivered: ProcessedItem[] = [];
    const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const ids = idsFromUserText(userTextFromInit(init));
      return geminiOk({
        items: [
          aiItem(ids[0], { fuentes: [ids[0], ids[1], "n_id_inventado"] }),
          aiItem(ids[2], { fuentes: [ids[2]] }),
        ],
      });
    }) as typeof fetch;

    const outcome = await summarizeArticles(articles, config, {
      fetchImpl: fakeFetch,
      sleep: async () => undefined,
      onItems: (items) => {
        delivered.push(...items);
      },
    });

    assert.equal(outcome.processed, 2);
    assert.equal(outcome.failed.length, 0);
    assert.equal(delivered.length, 2);
    assert.equal(delivered[0].input.id, articles[0].id);
    assert.deepEqual(delivered[0].sources.map((source) => source.id), [articles[0].id, articles[1].id]);
    assert.equal(delivered[1].input.id, articles[2].id);
    assert.deepEqual(delivered[1].sources.map((source) => source.id), [articles[2].id]);
  });

  it("reintenta individualmente solo los elementos inválidos o ausentes de un lote", async () => {
    const articles = Array.from({ length: 3 }, (_, index) => makeArticle(index + 1));
    const config = makeConfig({ LLM_BATCH_SIZE: "3" });
    const seen: string[][] = [];
    const delivered: ProcessedItem[] = [];
    const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const ids = idsFromUserText(userTextFromInit(init));
      seen.push(ids);
      if (seen.length === 1) {
        // El tercer elemento falta en la respuesta y el segundo es inválido.
        return geminiOk({ items: [aiItem(ids[0]), aiItem(ids[1], { resumen_es: "corto" })] });
      }
      return geminiOk({ items: ids.map((id) => aiItem(id)) });
    }) as typeof fetch;

    const outcome = await summarizeArticles(articles, config, {
      fetchImpl: fakeFetch,
      sleep: async () => undefined,
      onItems: (items) => {
        delivered.push(...items);
      },
    });

    assert.equal(seen.length, 3);
    assert.deepEqual(seen[0], articles.map((article) => article.id));
    assert.deepEqual(seen.slice(1).flat().sort(), [articles[1].id, articles[2].id].sort());
    assert.equal(outcome.processed, 3);
    assert.equal(delivered.length, 3);
  });

  it("si el lote entero devuelve texto no JSON, reintenta cada noticia por separado", async () => {
    const articles = [makeArticle(1), makeArticle(2)];
    const config = makeConfig({ LLM_BATCH_SIZE: "2" });
    let calls = 0;
    const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      if (calls === 1) return geminiOk("Lo siento, no puedo devolver JSON esta vez.");
      const ids = idsFromUserText(userTextFromInit(init));
      return geminiOk({ items: ids.map((id) => aiItem(id)) });
    }) as typeof fetch;

    const outcome = await summarizeArticles(articles, config, {
      fetchImpl: fakeFetch,
      sleep: async () => undefined,
    });

    assert.equal(calls, 3);
    assert.equal(outcome.processed, 2);
    assert.equal(outcome.failed.length, 0);
  });

  it("ante un 429 persistente guarda lo ya procesado y detiene el resto sin lanzar excepción", async () => {
    const articles = [makeArticle(1), makeArticle(2), makeArticle(3)];
    const config = makeConfig({ LLM_BATCH_SIZE: "1", LLM_MAX_RETRIES: "1" });
    const sleeps: number[] = [];
    let calls = 0;
    const delivered: ProcessedItem[] = [];
    const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      const ids = idsFromUserText(userTextFromInit(init));
      if (ids[0] === articles[0].id) return geminiOk({ items: [aiItem(ids[0])] });
      return new Response(JSON.stringify({ error: { message: "Quota exceeded" } }), { status: 429 });
    }) as typeof fetch;

    const outcome = await summarizeArticles(articles, config, {
      fetchImpl: fakeFetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      onItems: (items) => {
        delivered.push(...items);
      },
    });

    assert.equal(calls, 3); // 1 llamada correcta + 2 intentos (inicial + 1 reintento) para la segunda
    assert.equal(sleeps.length, 1);
    assert.equal(outcome.processed, 1);
    assert.deepEqual(delivered.map((item) => item.input.id), [articles[0].id]);
    assert.equal(outcome.stopReason, "rate_limit");
    assert.equal(outcome.failed.length, 2);
    assert.deepEqual(outcome.failed.map((failure) => failure.article.id), [articles[1].id, articles[2].id]);
  });

  it("propaga errores fatales (401) sin entregar elementos", async () => {
    const config = makeConfig();
    const fakeFetch = (async () => new Response(JSON.stringify({ error: { message: "Unauthorized" } }), { status: 401 })) as typeof fetch;
    let hookCalled = false;

    await assert.rejects(
      summarizeArticles([makeArticle(1)], config, {
        fetchImpl: fakeFetch,
        sleep: async () => undefined,
        onItems: () => {
          hookCalled = true;
        },
      }),
      (error: unknown) => error instanceof LlmApiError && error.kind === "auth",
    );
    assert.equal(hookCalled, false);
  });
});
