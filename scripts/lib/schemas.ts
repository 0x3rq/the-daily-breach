import { z } from "zod";
import {
  CATEGORIES,
  RELEVANCE_LEVELS,
  type Category,
  type Country,
  type NewsArticle,
  type NewsData,
  type Relevance,
} from "../../src/types/news";

export class LlmResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmResponseError";
  }
}

const RELEVANCE_KEYS: Record<string, Relevance> = {
  critica: "Crítica",
  critical: "Crítica",
  alta: "Alta",
  high: "Alta",
  media: "Media",
  medium: "Media",
  informativa: "Informativa",
  informativo: "Informativa",
  low: "Informativa",
};

const CATEGORY_KEYS: Record<string, Category> = {
  vulnerabilidad: "Vulnerabilidad",
  vulnerabilidades: "Vulnerabilidad",
  ransomware: "Ransomware",
  "brecha de datos": "Brecha de datos",
  "brechas de datos": "Brecha de datos",
  brecha: "Brecha de datos",
  ciberespionaje: "Ciberespionaje",
  espionaje: "Ciberespionaje",
  ciberataque: "Ciberataque",
  ciberataques: "Ciberataque",
  ataque: "Ciberataque",
  ataques: "Ciberataque",
  fraude: "Fraude",
  regulacion: "Regulación",
  normativa: "Regulación",
  legislacion: "Regulación",
  otras: "Otras",
  otros: "Otras",
  otra: "Otras",
  otro: "Otras",
};

const GLOBAL_CODES = new Set(["GLOBAL", "XX", "INT", "N/A", "NA", "MUNDIAL", "INTERNACIONAL"]);
const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;

function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function cleanText(value: unknown): unknown {
  if (typeof value !== "string") return value;
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeRelevance(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = stripAccents(value).toLowerCase().trim();
  return RELEVANCE_KEYS[key] ?? value.trim();
}

function normalizeCategory(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = stripAccents(value).toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return CATEGORY_KEYS[key] ?? "Otras";
}

let regionNames: Intl.DisplayNames | null | undefined;

function spanishCountryName(code: string): string | null {
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(["es"], { type: "region" });
    } catch {
      regionNames = null;
    }
  }
  if (!regionNames) return null;
  try {
    const name = regionNames.of(code);
    return name && name !== code ? name : null;
  } catch {
    return null;
  }
}

function normalizeCountry(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  const rawCode = record.codigo;
  if (typeof rawCode !== "string") return value;

  const code = rawCode.trim().toUpperCase();
  if (GLOBAL_CODES.has(code)) return { codigo: "GLOBAL", nombre: "Global" };

  const rawName = typeof record.nombre === "string" ? record.nombre.trim() : "";
  const nombre = rawName || spanishCountryName(code) || "";
  return { codigo: code, nombre };
}

function normalizeCves(value: unknown): string[] {
  const pieces: unknown[] = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\s,;]+/)
      : value === null || value === undefined
        ? []
        : [value];
  const found = new Set<string>();
  for (const piece of pieces) {
    if (typeof piece !== "string") continue;
    const matches = piece.toUpperCase().match(/CVE-\d{4}-\d{4,7}/g) ?? [];
    for (const match of matches) found.add(match);
  }
  return [...found];
}

const cleanString = (min: number, max: number) =>
  z.preprocess(
    cleanText,
    z
      .string()
      .min(min, `El texto debe tener al menos ${min} caracteres.`)
      .max(max, `El texto no puede superar ${max} caracteres.`),
  );

/**
 * Esquema estricto de cada elemento devuelto por el LLM. Los preprocesos solo
 * corrigen variantes equivalentes (acentos, mayúsculas, categorías sin tilde).
 */
export const LlmItemSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    titulo_es: cleanString(8, 240),
    resumen_es: cleanString(30, 1200),
    pais: z.preprocess(normalizeCountry, z.object({ codigo: z.string(), nombre: z.string().min(1).max(80) }).strict()).refine(
      (country) => country.codigo === "GLOBAL" || COUNTRY_CODE_PATTERN.test(country.codigo),
      { message: "pais.codigo debe ser un código ISO 3166-1 alfa-2 o GLOBAL." },
    ),
    relevancia: z.preprocess(normalizeRelevance, z.enum(RELEVANCE_LEVELS)),
    categoria: z.preprocess(normalizeCategory, z.enum(CATEGORIES)),
    cve: z.preprocess(normalizeCves, z.array(z.string().regex(/^CVE-\d{4}-\d{4,7}$/))),
  })
  .strict();

export type LlmItem = z.infer<typeof LlmItemSchema>;

/**
 * Extrae el objeto JSON de la respuesta del modelo, tolerando vallas de código
 * Markdown o texto alrededor del bloque JSON.
 */
export function extractJsonPayload(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) throw new LlmResponseError("La respuesta del modelo está vacía.");

  const candidates: string[] = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.push(fenced[1].trim());
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  const firstBracket = trimmed.indexOf("[");
  const lastBracket = trimmed.lastIndexOf("]");
  if (firstBracket !== -1 && lastBracket > firstBracket) candidates.push(trimmed.slice(firstBracket, lastBracket + 1));

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      // Probamos con el siguiente candidato.
    }
  }
  throw new LlmResponseError("La respuesta del modelo no contiene JSON válido.");
}

export interface ParsedLlmResponse {
  items: LlmItem[];
  invalidItems: number;
  rawItemCount: number;
}

/**
 * Valida la respuesta completa. Si un elemento individual es inválido no se
 * descarta todo el lote: se cuenta como inválido para reintentarlo después.
 */
export function parseLlmResponse(rawText: string): ParsedLlmResponse {
  const payload = extractJsonPayload(rawText);
  let rawItems: unknown;

  if (Array.isArray(payload)) {
    rawItems = payload;
  } else if (payload && typeof payload === "object" && Array.isArray((payload as Record<string, unknown>).items)) {
    rawItems = (payload as Record<string, unknown>).items;
  } else {
    throw new LlmResponseError('La respuesta debe ser un objeto JSON con la propiedad "items" (array).');
  }

  const items: LlmItem[] = [];
  const seenIds = new Set<string>();
  let invalidItems = 0;

  for (const rawItem of rawItems as unknown[]) {
    const result = LlmItemSchema.safeParse(rawItem);
    if (!result.success || seenIds.has(result.data.id)) {
      invalidItems += 1;
      continue;
    }
    seenIds.add(result.data.id);
    items.push(result.data);
  }

  return { items, invalidItems, rawItemCount: (rawItems as unknown[]).length };
}

const isoDateString = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: "Fecha ISO 8601 inválida.",
});

const httpUrl = z.string().refine(
  (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  },
  { message: "La URL debe usar http o https." },
);

export const NewsArticleSchema: z.ZodType<NewsArticle> = z
  .object({
    id: z.string().min(1),
    titulo_es: z.string().min(1),
    resumen_es: z.string().min(1),
    titulo_original: z.string().min(1),
    url_original: httpUrl,
    fuente: z.string().min(1),
    fecha_publicacion: isoDateString,
    pais: z.object({
      codigo: z.string().regex(/^(?:[A-Z]{2}|GLOBAL)$/),
      nombre: z.string().min(1),
    }),
    relevancia: z.enum(RELEVANCE_LEVELS),
    categoria: z.enum(CATEGORIES),
    cve: z.array(z.string().regex(/^CVE-\d{4}-\d{4,7}$/)),
    fecha_ingesta: isoDateString,
    demo: z.boolean().optional(),
  })
  .strict();

export const NewsDataSchema: z.ZodType<NewsData> = z
  .object({
    version: z.literal(1),
    lastUpdated: isoDateString,
    esDemo: z.boolean(),
    articles: z.array(NewsArticleSchema),
  })
  .strict();

/** Construye el objeto final que se guarda en data/news.json a partir del LLM. */
export function toNewsArticle(
  input: { id: string; titulo_original: string; url_original: string; fuente: string; fecha_publicacion: string },
  ai: LlmItem,
  fechaIngesta: string,
): NewsArticle {
  const article: NewsArticle = {
    id: input.id,
    titulo_es: ai.titulo_es,
    resumen_es: ai.resumen_es,
    titulo_original: input.titulo_original,
    url_original: input.url_original,
    fuente: input.fuente,
    fecha_publicacion: input.fecha_publicacion,
    pais: ai.pais as Country,
    relevancia: ai.relevancia,
    categoria: ai.categoria,
    cve: ai.cve,
    fecha_ingesta: fechaIngesta,
  };
  return article;
}
