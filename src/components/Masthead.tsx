"use client";

import type { CSSProperties } from "react";
import { formatEditionDate, formatRelativeUpdate } from "@/lib/format";
import { toLocalDateKey } from "@/lib/filters";
import { GlobeIcon, ShieldIcon } from "./Icons";
import ThemeToggle from "./ThemeToggle";
import WallpaperPicker from "./WallpaperPicker";

interface MastheadProps {
  now: Date;
  hydrated: boolean;
  lastUpdated: string;
}

/**
 * Cabecera flotante de vidrio: marca con icono tipo app, fondo de aurora,
 * conmutador de tema y acceso al mapa mundial. Debajo, la línea de edición.
 */
export default function Masthead({ now, hydrated, lastUpdated }: MastheadProps) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.trim() ?? "";
  const editionDate = formatEditionDate(now, hydrated ? undefined : "UTC");
  const editionKey = hydrated ? toLocalDateKey(now) : now.toISOString().slice(0, 10);
  const updatedLabel = formatRelativeUpdate(lastUpdated, now);

  return (
    <header>
      <div className="topbar glass reveal">
        <a
          className="brand"
          href={`${basePath}/`}
          aria-label="The Daily Breach — Volver a la portada"
        >
          <span className="icon g-blue">
            <ShieldIcon className="ic" />
          </span>
          <span className="brand-text">
            <strong>The Daily Breach</strong>
            <small>Periodismo internacional de ciberseguridad</small>
          </span>
        </a>

        <div className="top-actions">
          <WallpaperPicker />
          <ThemeToggle />
          <a
            href={`${basePath}/mapa/`}
            title="Ver el mapa mundial de noticias por país"
            className="btn-glass"
          >
            <span className="icon g-teal">
              <GlobeIcon className="ic" />
            </span>
            Mapa mundial
          </a>
        </div>
      </div>

      <div className="edition-line reveal" style={{ "--d": "0.05s" } as CSSProperties}>
        <span className="kicker">Edición internacional</span>
        <span className="sep" aria-hidden="true" />
        <time dateTime={editionKey}>{editionDate}</time>
        <span className="push">
          <span className="live">
            <i aria-hidden="true" />
            <span>{updatedLabel}</span>
          </span>
        </span>
      </div>
    </header>
  );
}
