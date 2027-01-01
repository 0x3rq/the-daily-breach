"use client";

import { formatEditionDate, formatRelativeUpdate } from "@/lib/format";
import { toLocalDateKey } from "@/lib/filters";
import { GlobeIcon } from "./Icons";
import ThemeToggle from "./ThemeToggle";

interface MastheadProps {
  now: Date;
  hydrated: boolean;
  lastUpdated: string;
}

/**
 * Cabecera clásica de periódico: fecha de edición a la izquierda, nombre en el
 * centro y estado de actualización + conmutador de tema a la derecha.
 */
export default function Masthead({ now, hydrated, lastUpdated }: MastheadProps) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.trim() ?? "";
  const editionDate = formatEditionDate(now, hydrated ? undefined : "UTC");
  const editionKey = hydrated ? toLocalDateKey(now) : now.toISOString().slice(0, 10);
  const updatedLabel = formatRelativeUpdate(lastUpdated, now);

  return (
    <header className="relative">
      <div aria-hidden="true" className="h-[3px] bg-accent" />
      <div className="border-b-[3px] border-double border-rule-strong">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 items-center gap-4 py-4 md:grid-cols-[1fr_auto_1fr] md:gap-6 md:py-5">
            <div className="order-2 flex flex-col items-center gap-1 text-center md:order-1 md:items-start md:text-left">
              <span className="kicker text-accent">Edición internacional</span>
              <time dateTime={editionKey} className="text-[0.82rem] font-medium text-ink-soft">
                {editionDate}
              </time>
            </div>

            <h1 className="order-1 text-center">
              <a
                href={`${basePath}/`}
                aria-label="The Daily Breach — Volver a la portada"
                className="inline-block whitespace-nowrap no-underline"
              >
                <span className="font-serif text-[2.15rem] font-bold leading-none tracking-[-0.035em] text-ink min-[420px]:text-[2.45rem] sm:text-[3.2rem] lg:text-[3.65rem]">
                  The Daily <em className="font-medium italic">Breach</em>
                  <span className="text-accent">.</span>
                </span>
              </a>
              <span className="mt-2 block text-[0.6rem] font-semibold uppercase tracking-[0.2em] text-muted sm:text-[0.66rem] sm:tracking-[0.24em]">
                Periodismo internacional de ciberseguridad
              </span>
            </h1>

            <div className="order-3 flex flex-wrap items-center justify-center gap-3 md:justify-end">
              <a
                href={`${basePath}/mapa/`}
                title="Ver el mapa mundial de noticias por país"
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[0.66rem] font-bold uppercase tracking-[0.1em] text-paper no-underline transition-opacity hover:opacity-80"
              >
                <GlobeIcon className="h-3.5 w-3.5" />
                Mapa mundial
              </a>
              <p className="flex items-center gap-2 text-[0.76rem] font-medium text-muted">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-accent" />
                <span>{updatedLabel}</span>
              </p>
              <span aria-hidden="true" className="h-5 w-px bg-rule" />
              <ThemeToggle />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
