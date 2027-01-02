import type { ComponentType, SVGProps } from "react";
import type { Category, Severity } from "@/types/news";
import { BoltIcon, BugIcon, DatabaseIcon, EyeIcon, LockIcon, MailIcon, ScaleIcon, ShieldIcon } from "./Icons";

interface CategoryMeta {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  gradient: string;
}

/** El color del icono sigue la gravedad para que toda la tarjeta hable el mismo idioma visual. */
const SEVERITY_GRADIENT: Record<Severity, string> = {
  Informativo: "g-green",
  Normal: "g-blue",
  Importante: "g-orange",
  Crítico: "g-red",
};

const CATEGORY_META: Record<Category, CategoryMeta> = {
  Ransomware: { icon: LockIcon, gradient: "g-red" },
  Vulnerabilidad: { icon: BugIcon, gradient: "g-violet" },
  "Brecha de datos": { icon: DatabaseIcon, gradient: "g-pink" },
  Ciberespionaje: { icon: EyeIcon, gradient: "g-cyan" },
  Ciberataque: { icon: BoltIcon, gradient: "g-orange" },
  Fraude: { icon: MailIcon, gradient: "g-orange" },
  Regulación: { icon: ScaleIcon, gradient: "g-teal" },
  Otras: { icon: ShieldIcon, gradient: "g-blue" },
};

interface CategoryIconProps {
  categoria: Category;
  size?: "sm" | "md" | "lg";
  severity?: Severity;
  className?: string;
}

/** Icono tipo app (squircle con degradado) asociado a la categoría de la noticia. */
export default function CategoryIcon({ categoria, size = "md", severity, className }: CategoryIconProps) {
  const meta = CATEGORY_META[categoria] ?? CATEGORY_META.Otras;
  const gradient = severity ? SEVERITY_GRADIENT[severity] : meta.gradient;
  const Icon = meta.icon;
  const sizeClass = size === "lg" ? "icon-lg" : size === "sm" ? "icon-sm" : "";
  const iconClass = size === "lg" ? "ic ic-lg" : size === "sm" ? "ic ic-sm" : "ic";
  return (
    <span className={`icon ${gradient} ${sizeClass} ${className ?? ""}`.trim()} aria-hidden="true">
      <Icon className={iconClass} />
    </span>
  );
}

export function categoryGradient(categoria: Category): string {
  return (CATEGORY_META[categoria] ?? CATEGORY_META.Otras).gradient;
}
