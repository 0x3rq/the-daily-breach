/** Utilidades de formato para la portada (sin dependencias externas). */

const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();

function getDateTimeFormatter(timeZone?: string): Intl.DateTimeFormat {
  const key = timeZone ?? "__local__";
  let formatter = dateTimeFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("es-ES", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      ...(timeZone ? { timeZone } : {}),
    });
    dateTimeFormatters.set(key, formatter);
  }
  return formatter;
}

/**
 * Fecha y hora del artículo. Sin `timeZone` usa la zona local del navegador;
 * en el HTML estático se pasa "UTC" para que la hidratación sea determinista.
 */
export function formatDateTime(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Fecha desconocida";
  try {
    return getDateTimeFormatter(timeZone)
      .format(date)
      .replace(/,\s*/, " · ")
      .replace(/\s+/g, " ");
  } catch {
    return iso;
  }
}

/** "Miércoles, 23 de diciembre de 2026" (con zona opcional para el render inicial). */
export function formatEditionDate(date: Date, timeZone?: string): string {
  if (Number.isNaN(date.getTime())) return "";
  try {
    const formatted = new Intl.DateTimeFormat("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      ...(timeZone ? { timeZone } : {}),
    }).format(date);
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  } catch {
    return "";
  }
}

/** "23 dic 2026" para etiquetas cortas. */
export function formatDateOnly(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("es-ES", {
      day: "numeric",
      month: "short",
      year: "numeric",
      ...(timeZone ? { timeZone } : {}),
    })
      .format(date)
      .replace(/\s+/g, " ");
  } catch {
    return iso;
  }
}

/**
 * Texto del indicador de actualización:
 * "Actualizado hace menos de 1 min", "hace 12 min", "hace 2 h 5 min", "hace 2 días".
 */
export function formatRelativeUpdate(iso: string, now: Date): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then) || Number.isNaN(now.getTime())) return "Actualización reciente";
  const elapsedMs = Math.max(0, now.getTime() - then);
  const totalMinutes = Math.floor(elapsedMs / 60_000);

  if (totalMinutes < 1) return "Actualizado hace menos de 1 min";
  if (totalMinutes < 60) return `Actualizado hace ${totalMinutes} min`;

  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalHours < 24) {
    return minutes === 0 ? `Actualizado hace ${totalHours} h` : `Actualizado hace ${totalHours} h ${minutes} min`;
  }

  const days = Math.floor(totalHours / 24);
  return days === 1 ? "Actualizado hace 1 día" : `Actualizado hace ${days} días`;
}

let regionCodes: Intl.DisplayNames | null | undefined;

/** Comprueba que el código sea una región ISO 3166-1 real (no XX, ZZ ni inventados). */
function isKnownRegionCode(code: string): boolean {
  if (regionCodes === undefined) {
    try {
      regionCodes = new Intl.DisplayNames(["es"], { type: "region", fallback: "none" });
    } catch {
      regionCodes = null;
    }
  }
  if (!regionCodes) return code !== "XX" && code !== "ZZ";
  try {
    const name = regionCodes.of(code);
    return Boolean(name) && name !== "Región desconocida";
  } catch {
    return false;
  }
}

/** Emoji de bandera a partir del código ISO 3166-1 alfa-2; "GLOBAL" usa el globo terráqueo. */
export function countryFlag(code: string): string {
  if (code === "GLOBAL") return "🌐";
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized) || !isKnownRegionCode(normalized)) return "🏳️";
  return String.fromCodePoint(...[...normalized].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

/** Código de país para mostrar junto a la bandera (GLOBAL se abrevia como "INT"). */
export function countryCodeLabel(code: string): string {
  return code === "GLOBAL" ? "INT" : code.toUpperCase();
}

export function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function joinClasses(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}
