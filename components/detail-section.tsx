"use client";

import { Button } from "@heroui/button";
import { Skeleton } from "@heroui/skeleton";
import clsx from "clsx";

export interface DetailSectionProps {
  title: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  count?: number;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  emptyLabel: string;
  isEmpty: boolean;
  /** Nota al pie de la cabecera (origen del dato, etc.) */
  hint?: string;
  children?: React.ReactNode;
}

/**
 * Cascaron comun de los paneles del detalle. Centraliza los cuatro estados
 * (cargando / error / vacio / con datos) para que Telefonos y Trabajos se vean
 * iguales aunque uno consulte la DB local y el otro una API externa lenta.
 */
export function DetailSection({
  title,
  icon: Icon,
  count,
  loading,
  error,
  onRetry,
  emptyLabel,
  isEmpty,
  hint,
  children,
}: DetailSectionProps) {
  return (
    <section className="flex flex-col rounded-lg border border-divider">
      <header className="flex items-center gap-2.5 border-b border-divider px-4 py-3">
        <Icon className="text-default-500" size={14} />
        <h2 className="text-sm font-semibold tracking-tight text-foreground">{title}</h2>

        {!loading && !error && count !== undefined && count > 0 && (
          <span className="rounded-full bg-default-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-default-600">
            {count}
          </span>
        )}

        {hint && <span className="ml-auto text-[11px] text-default-400">{hint}</span>}
      </header>

      <div className="p-4">
        {loading ? (
          <div className="flex flex-col gap-3" aria-busy="true" aria-label={`Cargando ${title}`}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-9 w-9 rounded-md" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className={clsx("h-3 rounded", i === 0 ? "w-32" : "w-24")} />
                  <Skeleton className="h-2.5 w-40 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-danger">{error}</p>
            {onRetry && (
              <Button size="sm" variant="bordered" onPress={onRetry}>
                Reintentar
              </Button>
            )}
          </div>
        ) : isEmpty ? (
          <p className="text-sm text-default-400">{emptyLabel}</p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}
