"use client";

import { Button } from "@heroui/button";
import { addToast } from "@heroui/toast";
import clsx from "clsx";
import posthog from "posthog-js";

import { ShareIcon } from "@/components/icons";

export interface SharePersonButtonProps {
  dni: string;
  nombre?: string;
  className?: string;
}

export function SharePersonButton({ dni, nombre, className }: SharePersonButtonProps) {
  const handleShare = async () => {
    const url = `${window.location.origin}/panel/personas/${dni}`;
    const title = nombre ? `Perfil de ${nombre}` : "Perfil de persona";

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text: title, url });
        posthog.capture("person_shared", { method: "native" });
      } catch (err) {
        // El usuario cerró la hoja nativa: no es un error.
        if (err instanceof Error && err.name === "AbortError") return;
        posthog.captureException(err);
        addToast({ title: "No se pudo compartir el enlace", color: "danger" });
      }

      return;
    }

    try {
      await navigator.clipboard.writeText(url);
      addToast({ title: "Enlace copiado", description: url, color: "success" });
      posthog.capture("person_shared", { method: "clipboard" });
    } catch {
      addToast({ title: "No se pudo copiar el enlace", color: "danger" });
    }
  };

  return (
    <Button
      className={clsx("w-full", className)}
      size="sm"
      startContent={<ShareIcon size={12} />}
      variant="bordered"
      onPress={handleShare}
    >
      Compartir
    </Button>
  );
}
