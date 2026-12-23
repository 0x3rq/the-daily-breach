"use client";

import { MoonIcon, SunIcon } from "./Icons";

const STORAGE_KEY = "daily-breach-theme";

/**
 * Conmuta entre papel (claro) y nocturno (oscuro). El icono visible lo decide
 * el CSS según `data-theme`, de modo que el HTML hidratado no cambia.
 */
export default function ThemeToggle() {
  function handleToggle() {
    const root = document.documentElement;
    const explicit = root.dataset.theme;
    const current =
      explicit === "dark" || explicit === "light"
        ? explicit
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    const next = current === "dark" ? "light" : "dark";

    root.dataset.theme = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Sin almacenamiento disponible (modo privado estricto): el cambio dura la sesión.
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label="Cambiar entre tema claro y oscuro"
      title="Cambiar tema"
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rule bg-surface text-ink-soft transition-colors hover:border-rule-strong hover:text-ink"
    >
      <SunIcon className="theme-icon-sun h-4 w-4" />
      <MoonIcon className="theme-icon-moon h-4 w-4" />
    </button>
  );
}
