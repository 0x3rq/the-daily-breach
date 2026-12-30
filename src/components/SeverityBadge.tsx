import { SEVERITY_META } from "@/lib/constants";
import { joinClasses } from "@/lib/format";
import type { Severity } from "@/types/news";

interface SeverityBadgeProps {
  severity: Severity;
  size?: "sm" | "md";
  className?: string;
}

/** Semáforo de gravedad con color y texto (nunca solo color). */
export default function SeverityBadge({ severity, size = "md", className }: SeverityBadgeProps) {
  const meta = SEVERITY_META[severity];
  return (
    <span
      className={joinClasses(
        "severity-badge",
        `severity-badge--${meta.slug}`,
        size === "sm" ? "px-2 py-[0.22rem] text-[0.58rem]" : "px-2.5 py-1 text-[0.63rem]",
        className,
      )}
      title={`Gravedad ${meta.label}: ${meta.description}`}
    >
      <span aria-hidden="true" className="h-[0.45em] w-[0.45em] rounded-full bg-current" />
      <span>{meta.label}</span>
    </span>
  );
}
