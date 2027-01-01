import { CATEGORIES, RELEVANCE_LEVELS, SEVERITY_LEVELS, type FeedArticle } from "../../src/types/news";
import type { IngestConfig } from "./config";
import { buildBatchUserPrompt, RESPONSE_JSON_EXAMPLE, SYSTEM_PROMPT } from "./prompts";
import { LlmResponseError, parseLlmResponse, type LlmItem } from "./schemas";

export type LlmErrorKind = "auth" | "rate_limit" | "transient" | "bad_request" | "config" | "invalid_response";

export class LlmApiError extends Error {
  constructor(
    message: string,
    public readonly kind: LlmErrorKind,
    public readonly status?: number,
    public readonly retryable = false,
    public readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "LlmApiError";
  }
}

/** Errores que no tiene sentido reintentar ni continuar con más lotes. */
export function isFatalLlmError(error: unknown): boolean {
  return (
    error instanceof LlmApiError &&
    (error.kind === "auth" || error.kind === "config" || error.kind === "bad_request")
  );
}

function truncate(text: string, max = 320): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function providerMessage(bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as unknown;
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      const error = record.error as Record<string, unknown> | string | undefined;
      if (typeof error === "string" && error.trim()) return error;
      if (error && typeof error === "object" && typeof error.message === "string") {
        const status = typeof error.status === "string" ? ` (${error.status})` : "";
        return `${error.message}${status}`;
      }
      if (typeof record.message === "string") return record.message;
    }
  } catch {
    // El cuerpo no es JSON; devolvemos un fragmento del texto.
  }
  return truncate(bodyText) || "sin detalle";
}

function parseRetryAfterMs(headers: Headers | undefined, bodyText: string, nowMs = Date.now()): number | undefined {
  const header = headers?.get("retry-after")?.trim();
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
    const dateMs = Date.parse(header);
    if (Number.isFinite(dateMs)) return Math.max(0, dateMs - nowMs);
  }
  const match = bodyText.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (match?.[1]) {
    const seconds = Number(match[1]);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
  }
  return undefined;
}

function apiErrorFromResponse(response: Response, bodyText: string): LlmApiError {
  const status = response.status;
  const message = providerMessage(bodyText);
  let kind: LlmErrorKind;
  if (status === 401 || status === 403) kind = "auth";
  else if (status === 404) kind = "config";
  else if (status === 429) kind = "rate_limit";
  else if ([408, 409, 425].includes(status) || status >= 500) kind = "transient";
  else kind = "bad_request";

  const retryable = kind === "rate_limit" || kind === "transient";
  const retryAfterMs = parseRetryAfterMs(response.headers, bodyText);
  return new LlmApiError(`LLM HTTP ${status}: ${truncate(message)}`, kind, status, retryable, retryAfterMs);
}

async function safeFetch(fetchImpl: typeof fetch, url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  try {
    return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    const name = error instanceof Error ? error.name : "Error";
    const message = error instanceof Error ? error.message : String(error);
    throw new LlmApiError(`No se pudo contactar con el proveedor LLM (${name}: ${truncate(message, 160)})`, "transient", undefined, true);
  }
}

async function readResponseText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch (error) {
    const name = error instanceof Error ? error.name : "Error";
    const message = error instanceof Error ? error.message : String(error);
    throw new LlmApiError(`Se cortó la lectura de la respuesta del LLM (${name}: ${truncate(message, 160)})`, "transient", response.status, true);
  }
}

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING" },
          fuentes: { type: "ARRAY", items: { type: "STRING" } },
          titulo_es: { type: "STRING" },
          resumen_es: { type: "STRING" },
          pais: {
            type: "OBJECT",
            properties: {
              codigo: { type: "STRING" },
              nombre: { type: "STRING" },
            },
            required: ["codigo", "nombre"],
          },
          relevancia: { type: "STRING", enum: [...RELEVANCE_LEVELS] },
          gravedad: { type: "STRING", enum: [...SEVERITY_LEVELS] },
          me_afecta: { type: "STRING" },
          categoria: { type: "STRING", enum: [...CATEGORIES] },
          cve: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: [
          "id",
          "fuentes",
          "titulo_es",
          "resumen_es",
          "pais",
          "relevancia",
          "gravedad",
          "me_afecta",
          "categoria",
          "cve",
        ],
        propertyOrdering: [
          "id",
          "fuentes",
          "titulo_es",
          "resumen_es",
          "pais",
          "relevancia",
          "gravedad",
          "me_afecta",
          "categoria",
          "cve",
        ],
      },
    },
  },
  required: ["items"],
};

async function requestGemini(
  config: IngestConfig,
  system: string,
  user: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const model = config.model.replace(/^models\//, "");
  const url = `${config.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
      responseSchema: GEMINI_RESPONSE_SCHEMA,
    },
  };

  const response = await safeFetch(
    fetchImpl,
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey },
      body: JSON.stringify(body),
    },
    config.llmTimeoutMs,
  );
  const raw = await readResponseText(response);
  if (!response.ok) throw apiErrorFromResponse(response, raw);

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new LlmApiError("Gemini devolvió una respuesta HTTP 200 que no es JSON.", "invalid_response", response.status, true);
  }
  const record = (data ?? {}) as Record<string, unknown>;
  const feedback = record.promptFeedback as Record<string, unknown> | undefined;
  if (feedback?.blockReason) {
    throw new LlmApiError(`Gemini bloqueó la petición (blockReason: ${String(feedback.blockReason)}).`, "invalid_response", response.status, false);
  }
  const candidates = Array.isArray(record.candidates) ? (record.candidates as Array<Record<string, unknown>>) : [];
  const candidate = candidates[0];
  const content = candidate?.content as Record<string, unknown> | undefined;
  const parts = Array.isArray(content?.parts) ? (content?.parts as Array<Record<string, unknown>>) : [];
  const text = parts
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .filter(Boolean)
    .join("")
    .trim();

  if (!text) {
    const finishReason = candidate?.finishReason ? String(candidate.finishReason) : "desconocido";
    throw new LlmApiError(`Gemini no devolvió texto (finishReason: ${finishReason}).`, "invalid_response", response.status, true);
  }
  return text;
}

function openAiContentText(data: unknown): { text: string; finishReason?: string } {
  const record = (data ?? {}) as Record<string, unknown>;
  const choices = Array.isArray(record.choices) ? (record.choices as Array<Record<string, unknown>>) : [];
  const choice = choices[0];
  if (!choice) return { text: "" };
  const message = choice.message as Record<string, unknown> | undefined;
  const content = message?.content;
  let text = "";
  if (typeof content === "string") {
    text = content;
  } else if (Array.isArray(content)) {
    text = content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object") {
          const item = part as Record<string, unknown>;
          if (typeof item.text === "string") return item.text;
          if (typeof item.content === "string") return item.content;
        }
        return "";
      })
      .join("");
  } else if (typeof choice.text === "string") {
    text = choice.text;
  }
  return { text: text.trim(), finishReason: typeof choice.finish_reason === "string" ? choice.finish_reason : undefined };
}

async function requestOpenAiCompatible(
  config: IngestConfig,
  system: string,
  user: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const base = config.baseUrl.replace(/\/+$/, "");
  const url = /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
  const baseBody = {
    model: config.model,
    temperature: 0.2,
    stream: false,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  };

  const post = async (jsonMode: boolean): Promise<{ response: Response; raw: string }> => {
    const body = jsonMode ? { ...baseBody, response_format: { type: "json_object" } } : baseBody;
    const response = await safeFetch(
      fetchImpl,
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify(body),
      },
      config.llmTimeoutMs,
    );
    const raw = await readResponseText(response);
    return { response, raw };
  };

  let { response, raw } = await post(true);
  // Algunos endpoints compatibles con OpenAI no aceptan response_format.
  if (!response.ok && response.status === 400 && /response_format|json_object|json mode/i.test(raw)) {
    ({ response, raw } = await post(false));
  }
  if (!response.ok) throw apiErrorFromResponse(response, raw);

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new LlmApiError("El endpoint compatible devolvió una respuesta HTTP 200 que no es JSON.", "invalid_response", response.status, true);
  }
  const { text, finishReason } = openAiContentText(data);
  if (!text) {
    throw new LlmApiError(
      `El endpoint compatible no devolvió contenido (finish_reason: ${finishReason ?? "desconocido"}).`,
      "invalid_response",
      response.status,
      true,
    );
  }
  return text;
}

function requestCompletion(
  config: IngestConfig,
  system: string,
  user: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  return config.provider === "gemini"
    ? requestGemini(config, system, user, fetchImpl)
    : requestOpenAiCompatible(config, system, user, fetchImpl);
}

export interface CallLlmDeps {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  onRetry?: (info: { attempt: number; delayMs: number; error: LlmApiError }) => void;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Calcula el backoff exponencial con jitter, respetando Retry-After y un tope máximo. */
export function computeRetryDelayMs(
  config: Pick<IngestConfig, "llmRetryBaseDelayMs" | "llmMaxRetryDelayMs">,
  error: LlmApiError,
  retryNumber: number,
  random: () => number = Math.random,
): number {
  const exponential = config.llmRetryBaseDelayMs * 2 ** Math.max(0, retryNumber - 1);
  const requested = error.retryAfterMs !== undefined ? Math.max(error.retryAfterMs, exponential) : exponential;
  const capped = Math.min(requested, config.llmMaxRetryDelayMs);
  if (capped <= 0) return 0;
  const jitter = Math.floor(random() * Math.min(2500, capped * 0.25));
  return Math.min(capped + jitter, config.llmMaxRetryDelayMs);
}

/**
 * Llama al proveedor configurado con reintentos y backoff exponencial.
 * - 429, 408/409/425, 5xx, timeouts y fallos de red: reintentables.
 * - 401/403/404/400: no reintentables (se propagan como error fatal).
 */
export async function callLlm(
  config: IngestConfig,
  request: { system: string; user: string },
  deps: CallLlmDeps = {},
): Promise<string> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? defaultSleep;
  const random = deps.random ?? Math.random;
  let lastError: LlmApiError | undefined;
  const totalAttempts = config.llmMaxRetries + 1;

  for (let attempt = 1; attempt <= totalAttempts; attempt += 1) {
    try {
      return await requestCompletion(config, request.system, request.user, fetchImpl);
    } catch (error) {
      const apiError =
        error instanceof LlmApiError
          ? error
          : new LlmApiError(
              `Error inesperado del proveedor LLM: ${error instanceof Error ? error.message : String(error)}`,
              "transient",
              undefined,
              true,
            );
      lastError = apiError;
      if (!apiError.retryable || attempt >= totalAttempts) throw apiError;

      const delayMs = computeRetryDelayMs(config, apiError, attempt, random);
      deps.onRetry?.({ attempt, delayMs, error: apiError });
      await sleep(delayMs);
    }
  }

  throw lastError ?? new LlmApiError("Fallo desconocido al llamar al LLM.", "transient", undefined, false);
}

export interface ProcessedItem {
  /** Noticia principal del incidente (coincide con `ai.id`). */
  input: FeedArticle;
  /** Todas las noticias agrupadas en el incidente; la principal va primero. */
  sources: FeedArticle[];
  ai: LlmItem;
}

interface AlignedGroup {
  ai: LlmItem;
  primary: FeedArticle;
  sources: FeedArticle[];
}

export type SummarizeStopReason = "rate_limit" | "transient" | null;

export interface SummarizeOutcome {
  processed: number;
  failed: Array<{ article: FeedArticle; reason: string }>;
  stopReason: SummarizeStopReason;
  stopMessage?: string;
}

export interface SummarizeDeps extends CallLlmDeps {
  /** Se invoca con los elementos válidos de cada lote; permite persistir el avance. */
  onItems?: (items: ProcessedItem[]) => void | Promise<void>;
  log?: (message: string) => void;
}

function llmRequestFor(articles: FeedArticle[]): { system: string; user: string } {
  return {
    system: `${SYSTEM_PROMPT}\n\nEjemplo de forma (contenido ficticio): ${RESPONSE_JSON_EXAMPLE}`,
    user: buildBatchUserPrompt(articles),
  };
}

function alignItems(
  rawText: string,
  requested: FeedArticle[],
): { groups: AlignedGroup[]; covered: Set<string>; invalid: number } {
  const parsed = parseLlmResponse(rawText);
  const byId = new Map(requested.map((article) => [article.id, article]));
  const claimed = new Set<string>();
  const groups: AlignedGroup[] = [];
  let invalid = parsed.invalidItems;

  for (const item of parsed.items) {
    const primary = byId.get(item.id);
    if (!primary || claimed.has(primary.id)) {
      invalid += 1;
      continue;
    }

    // `fuentes` ya incluye el id principal tras la validación Zod. Descartamos
    // ids desconocidos o ya reclamados por un grupo anterior para no duplicar
    // noticias entre dos incidentes.
    const sources: FeedArticle[] = [primary];
    const seen = new Set<string>([primary.id]);
    for (const sourceId of item.fuentes) {
      if (seen.has(sourceId)) continue;
      const source = byId.get(sourceId);
      if (!source || claimed.has(source.id)) continue;
      seen.add(source.id);
      sources.push(source);
    }

    for (const source of sources) claimed.add(source.id);
    groups.push({ ai: item, primary, sources });
  }

  return { groups, covered: claimed, invalid };
}

/**
 * Procesa las noticias nuevas en lotes para minimizar llamadas al LLM.
 * - Si un lote devuelve JSON inválido o elementos inválidos/ausentes, se
 *   reintentan individualmente solo los artículos afectados.
 * - Un 429/5xx tras agotar reintentos detiene la ejecución de forma ordenada:
 *   lo ya procesado se conserva y el resto queda pendiente para la próxima ejecución.
 * - 401/403/404/400 se propagan como error fatal.
 */
export async function summarizeArticles(
  articles: FeedArticle[],
  config: IngestConfig,
  deps: SummarizeDeps = {},
): Promise<SummarizeOutcome> {
  const log = deps.log ?? (() => undefined);
  const chunks: FeedArticle[][] = [];
  for (let index = 0; index < articles.length; index += config.batchSize) {
    chunks.push(articles.slice(index, index + config.batchSize));
  }

  const callDeps: CallLlmDeps = {
    fetchImpl: deps.fetchImpl,
    sleep: deps.sleep,
    random: deps.random,
    onRetry: (info) => {
      log(
        `Reintento ${info.attempt}/${config.llmMaxRetries} en ${Math.round(info.delayMs)} ms por ${info.error.kind} (${info.error.message}).`,
      );
      deps.onRetry?.(info);
    },
  };

  const handled = new Set<string>();
  const failed: Array<{ article: FeedArticle; reason: string }> = [];
  let processed = 0;
  let stopReason: SummarizeStopReason = null;
  let stopMessage: string | undefined;

  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
    const chunk = chunks[chunkIndex];
    let batchGroups: AlignedGroup[] = [];
    let covered = new Set<string>();

    try {
      const rawText = await callLlm(config, llmRequestFor(chunk), callDeps);
      const aligned = alignItems(rawText, chunk);
      batchGroups = aligned.groups;
      covered = aligned.covered;
      const missingCount = chunk.length - covered.size;
      if (aligned.invalid > 0 || missingCount > 0) {
        log(
          `Lote ${chunkIndex + 1}/${chunks.length}: ${batchGroups.length} incidentes válidos (${covered.size}/${chunk.length} noticias); se reintentarán ${missingCount} individualmente.`,
        );
      }
    } catch (error) {
      if (error instanceof LlmResponseError) {
        log(`Lote ${chunkIndex + 1}/${chunks.length}: respuesta no válida (${error.message}); se reintentará individualmente.`);
      } else if (error instanceof LlmApiError) {
        if (error.kind === "invalid_response") {
          log(`Lote ${chunkIndex + 1}/${chunks.length}: ${error.message}; se reintentará individualmente.`);
        } else if (error.kind === "rate_limit" || error.kind === "transient") {
          stopReason = error.kind;
          stopMessage = error.message;
          log(`Lote ${chunkIndex + 1}/${chunks.length}: se detiene el procesamiento (${error.kind}): ${error.message}`);
        } else {
          throw error;
        }
      } else {
        throw error;
      }
    }

    const singleGroups: AlignedGroup[] = [];
    if (!stopReason) {
      const missing = chunk.filter((article) => !covered.has(article.id));
      for (const article of missing) {
        try {
          const rawText = await callLlm(config, llmRequestFor([article]), callDeps);
          const single = alignItems(rawText, [article]);
          const group = single.groups[0];
          if (group) {
            singleGroups.push(group);
            for (const source of group.sources) covered.add(source.id);
          } else {
            failed.push({ article, reason: "La respuesta individual del LLM no superó la validación." });
            handled.add(article.id);
            log(`Aviso: se omite "${article.titulo_original.slice(0, 80)}" tras reintento individual inválido.`);
          }
        } catch (error) {
          if (error instanceof LlmResponseError) {
            failed.push({ article, reason: `Respuesta individual no válida: ${error.message}` });
            handled.add(article.id);
            log(`Aviso: se omite "${article.titulo_original.slice(0, 80)}" (${error.message}).`);
            continue;
          }
          if (error instanceof LlmApiError) {
            if (error.kind === "rate_limit" || error.kind === "transient") {
              stopReason = error.kind;
              stopMessage = error.message;
              log(`Se detiene el procesamiento durante el reintento individual (${error.kind}): ${error.message}`);
              break;
            }
            if (error.kind === "invalid_response") {
              failed.push({ article, reason: error.message });
              handled.add(article.id);
              log(`Aviso: se omite "${article.titulo_original.slice(0, 80)}" (${error.message}).`);
              continue;
            }
            throw error;
          }
          throw error;
        }
      }
    }

    const order = new Map(chunk.map((article, index) => [article.id, index]));
    const combined = [...batchGroups, ...singleGroups].sort((a, b) => {
      const aIndex = Math.min(...a.sources.map((source) => order.get(source.id) ?? Number.MAX_SAFE_INTEGER));
      const bIndex = Math.min(...b.sources.map((source) => order.get(source.id) ?? Number.MAX_SAFE_INTEGER));
      return aIndex - bIndex;
    });
    const results: ProcessedItem[] = combined.map((group) => {
      for (const source of group.sources) handled.add(source.id);
      return { input: group.primary, sources: group.sources, ai: group.ai };
    });
    const groupedSources = results.reduce((total, item) => total + item.sources.length, 0);

    if (results.length > 0) {
      await deps.onItems?.(results);
      processed += results.length;
    }

    if (stopReason) break;
    log(
      `Lote ${chunkIndex + 1}/${chunks.length}: ${results.length} incidentes guardados (${groupedSources}/${chunk.length} noticias procesadas).`,
    );
  }

  // Todo lo que no llegó a procesarse ni a fallar explícitamente queda pendiente.
  for (const article of articles) {
    if (!handled.has(article.id)) {
      failed.push({ article, reason: stopMessage ?? "No procesado." });
      handled.add(article.id);
    }
  }

  return { processed, failed, stopReason, stopMessage };
}
