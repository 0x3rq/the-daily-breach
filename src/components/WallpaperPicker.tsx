"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "daily-breach-wallpaper";
const WALLPAPERS = [
  { id: "aurora", label: "Aurora" },
  { id: "sunset", label: "Atardecer" },
  { id: "ocean", label: "Océano" },
] as const;

type WallpaperId = (typeof WALLPAPERS)[number]["id"];

/** Selector de fondo de aurora: tiñe los acentos e iconos de toda la web. */
export default function WallpaperPicker() {
  const [active, setActive] = useState<WallpaperId>("aurora");

  useEffect(() => {
    const current = document.documentElement.dataset.wallpaper;
    if (current === "aurora" || current === "sunset" || current === "ocean") {
      setActive(current);
    }
  }, []);

  function choose(id: WallpaperId) {
    setActive(id);
    document.documentElement.dataset.wallpaper = id;
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // Sin almacenamiento disponible: el fondo dura la sesión.
    }
  }

  return (
    <div className="wall-dots" role="group" aria-label="Color de fondo">
      {WALLPAPERS.map((wallpaper) => (
        <button
          key={wallpaper.id}
          type="button"
          className={`wall-dot ${active === wallpaper.id ? "active" : ""}`}
          data-wallpaper={wallpaper.id}
          title={wallpaper.label}
          aria-label={`Fondo ${wallpaper.label}`}
          aria-pressed={active === wallpaper.id}
          onClick={() => choose(wallpaper.id)}
        />
      ))}
    </div>
  );
}
