import { RELEVANCE_META } from "@/lib/constants";
import { joinClasses } from "@/lib/format";
import type { Relevance } from "@/types/news";

interface RelevanceBadgeProps {
  relevance: Relevance;
  size?: "sm" | "md";
  className?: string;
}

/** Distintivo de relevancia editorial con color semántico y texto (no solo color). */
export default function RelevanceBadge({ relevance, size = "md", className }: RelevanceBadgeProps) {
  const meta = RELEVANCE_META[relevance];
  return (
    <span
      className={joinClasses(
        "relevance-badge",
        `relevance-badge--${meta.slug}`,
        size === "sm" ? "px-2 py-[0.22rem] text-[0.58rem]" : "px-2.5 py-1 text-[0.63rem]",
        className,
      )}
      title={`Relevancia ${meta.label}: ${meta.description}`}
    >
      <span aria-hidden="true" className="h-[0.4em] w-[0.4em] rounded-full bg-current" />
      <span>{meta.label}</span>
    </span>
  );
}
