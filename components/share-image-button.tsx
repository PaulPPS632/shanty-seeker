"use client";

import type { RefObject } from "react";

import { useState } from "react";
import { Button } from "@heroui/button";
import { addToast } from "@heroui/toast";
import clsx from "clsx";
import posthog from "posthog-js";

import { ImageIcon } from "@/components/icons";

export interface ShareImageButtonProps {
  /** Contenedor a capturar. Todo lo que tenga data-export-ignore se excluye. */
  objetivo: RefObject<HTMLElement | null>;
  /** Base del nombre de archivo, sin extension. */
  nombreArchivo: string;
  className?: string;
}

/** Nombre de archivo seguro en cualquier sistema. */
function limpiar(s: string): string {
  return (
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .toLowerCase() || "ficha"
  );
}

/** Margen alrededor del contenido en la imagen exportada, en px CSS. */
const MARGEN = 24;

/** 'transparent' o cualquier rgba con alfa 0. */
function esTransparente(color: string): boolean {
  if (!color || color === "transparent") return true;

  const m = color.match(/rgba?\(([^)]+)\)/);

  if (!m) return false;

  const partes = m[1].split(",").map((x) => parseFloat(x.trim()));

  return partes.length === 4 && partes[3] === 0;
}

/**
 * Color de fondo real detras del nodo.
 *
 * No vale mirar solo document.body: en esta app el <body> NO lleva
 * bg-background (app/layout.tsx), el fondo oscuro lo pone un div interior del
 * panel. getComputedStyle(body).backgroundColor devuelve "rgba(0, 0, 0, 0)",
 * que es un string TRUTHY, asi que un `|| "#000"` no salta nunca y el PNG sale
 * transparente -- que los visores pintan de blanco. De ahi que haya que subir
 * por el arbol hasta encontrar un color de verdad.
 */
function fondoEfectivo(nodo: HTMLElement): string {
  let el: Element | null = nodo;

  while (el) {
    const color = getComputedStyle(el).backgroundColor;

    if (!esTransparente(color)) return color;

    el = el.parentElement;
  }

  // Ni html ni body pintan fondo: se decide por el tema activo.
  return document.documentElement.classList.contains("dark") ? "#000000" : "#ffffff";
}

export function ShareImageButton({ objetivo, nombreArchivo, className }: ShareImageButtonProps) {
  const [generando, setGenerando] = useState(false);

  const generar = async (): Promise<{ blob: Blob; archivo: File } | null> => {
    const nodo = objetivo.current;

    if (!nodo) return null;

    // Import dinamico: la libreria pesa y solo hace falta cuando se pulsa. Asi
    // no entra en el bundle inicial de la pagina.
    const { domToBlob } = await import("modern-screenshot");

    // El pie con la fecha vive oculto en el DOM y solo se muestra durante la
    // captura: un volcado de datos sin fecha es engañoso, porque telefonos y
    // trabajos cambian.
    const pies = Array.from(nodo.querySelectorAll<HTMLElement>("[data-export-only]"));

    pies.forEach((el) => el.removeAttribute("hidden"));

    try {
      const blob = await domToBlob(nodo, {
        // 2x para que el texto no salga borroso al ampliarlo en WhatsApp.
        scale: 2,
        type: "image/png",
        // foreignObject rasteriza con fondo transparente; sin esto el PNG sale
        // con el texto claro sobre nada y es ilegible en cualquier visor.
        backgroundColor: fondoEfectivo(nodo),
        // El contenedor no tiene padding propio (el de la pagina vive en la
        // <section> de fuera), asi que sin esto el texto sale pegado al borde y
        // la primera columna del grid queda cortada.
        //
        // El padding SOLO no basta: desplaza el contenido pero no agranda el
        // lienzo, y entonces se corta por abajo y por la derecha. Hay que dar
        // tambien width/height con el margen ya sumado. Verificado renderizando
        // el PNG en headless y mirandolo.
        width: nodo.offsetWidth + MARGEN * 2,
        height: nodo.scrollHeight + MARGEN * 2,
        style: { padding: `${MARGEN}px`, boxSizing: "content-box" },
        // Fuera los controles: en una imagen compartida no sirven de nada.
        filter: (n) =>
          !(n instanceof Element && n.hasAttribute("data-export-ignore")),
      });

      if (!blob) return null;

      const archivo = new File([blob], `${limpiar(nombreArchivo)}.png`, { type: "image/png" });

      return { blob, archivo };
    } finally {
      pies.forEach((el) => el.setAttribute("hidden", ""));
    }
  };

  const handle = async () => {
    setGenerando(true);

    try {
      const r = await generar();

      if (!r) {
        addToast({ title: "No se pudo generar la imagen", color: "danger" });

        return;
      }

      // 1) Hoja nativa con archivo. Es lo que funciona en movil (WhatsApp,
      //    Telegram...). canShare({files}) es la comprobacion correcta:
      //    navigator.share existe en escritorio pero suele rechazar archivos.
      if (navigator.canShare?.({ files: [r.archivo] })) {
        try {
          await navigator.share({ files: [r.archivo] });
          posthog.capture("person_image_shared", { method: "native" });

          return;
        } catch (err) {
          // El usuario cerro la hoja: no es un error, y no hay que caer al
          // fallback porque descargaria un archivo que no pidio.
          if (err instanceof Error && err.name === "AbortError") return;
        }
      }

      // 2) Portapapeles: en escritorio es lo mas comodo, se pega directo en el
      //    chat. Solo Chromium lo soporta con imagenes.
      try {
        if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": r.blob })]);
          addToast({ title: "Imagen copiada", description: "Pegala donde quieras.", color: "success" });
          posthog.capture("person_image_shared", { method: "clipboard" });

          return;
        }
      } catch {
        /* sin permiso o sin soporte: se descarga */
      }

      // 3) Descarga.
      const url = URL.createObjectURL(r.blob);
      const a = document.createElement("a");

      a.href = url;
      a.download = r.archivo.name;
      a.click();
      URL.revokeObjectURL(url);

      addToast({ title: "Imagen descargada", description: r.archivo.name, color: "success" });
      posthog.capture("person_image_shared", { method: "download" });
    } catch (err) {
      posthog.captureException(err);
      addToast({
        title: "No se pudo generar la imagen",
        description: err instanceof Error ? err.message : undefined,
        color: "danger",
      });
    } finally {
      setGenerando(false);
    }
  };

  return (
    <Button
      className={clsx("w-full", className)}
      isLoading={generando}
      size="sm"
      startContent={generando ? undefined : <ImageIcon size={12} />}
      variant="bordered"
      onPress={handle}
    >
      {generando ? "Generando…" : "Imagen"}
    </Button>
  );
}
