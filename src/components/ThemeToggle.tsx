"use client";

import { MoonIcon, SunIcon } from "./Icons";

const STORAGE_KEY = "daily-breach-theme";

/**
 * Conmuta entre tema oscuro (aurora líquida) y claro (vidrio esmerilado).
 * El icono visible lo decide el CSS según `data-theme`.
 */
export default function ThemeToggle() {
  function handleToggle() {
    const root = document.documentElement;
    const current = root.dataset.theme === "light" ? "light" : "dark";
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
      className="round-btn"
    >
      <SunIcon className="theme-icon-sun ic ic-sm" />
      <MoonIcon className="theme-icon-moon ic ic-sm" />
    </button>
  );
}
