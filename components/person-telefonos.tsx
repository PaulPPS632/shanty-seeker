"use client";

import { Button } from "@heroui/button";
import { addToast } from "@heroui/toast";
import clsx from "clsx";
import posthog from "posthog-js";

import { TelefonoAgrupado } from "@/types";
import { PhoneIcon } from "@/components/icons";
import { DetailSection } from "@/components/detail-section";

// El campo `operador` viene con casing inconsistente desde osiptel ('MOVISTAR' vs 'movistar').
const OPERADOR_ESTILOS: Record<string, string> = {
  claro: "border-danger/30 bg-danger/10 text-danger",
  movistar: "border-primary/30 bg-primary/10 text-primary",
  entel: "border-secondary/30 bg-secondary/10 text-secondary",
  bitel: "border-warning/40 bg-warning/10 text-warning-600",
};

const normalizaOperador = (operador?: string | null) => (operador || "").trim().toLowerCase();

// 'YYYY/MM' -> 'MMM YYYY'
const formatPeriodo = (periodo?: string | null) => {
  if (!periodo) return null;
  const [anio, mes] = periodo.split("/");
  const idx = Number(mes) - 1;
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
  if (!anio || Number.isNaN(idx) || !meses[idx]) return periodo;
  return `${meses[idx]} ${anio}`;
};

const formatNumero = (telefono: string) =>
  telefono.length === 9 ? `${telefono.slice(0, 3)} ${telefono.slice(3, 6)} ${telefono.slice(6)}` : telefono;

export interface PersonTelefonosProps {
  telefonos: TelefonoAgrupado[];
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
}

export function PersonTelefonos({ telefonos, loading, error, onRetry }: PersonTelefonosProps) {
  const handleCopy = async (telefono: string) => {
    try {
      await navigator.clipboard.writeText(telefono);
      posthog.capture("phone_copied");
      addToast({ title: "Número copiado", description: formatNumero(telefono), color: "success" });
    } catch {
      addToast({ title: "No se pudo copiar el número", color: "danger" });
    }
  };

  return (
    <DetailSection
      count={telefonos.length}
      emptyLabel="Sin teléfonos registrados para este DNI."
      error={error}
      hint="osiptel"
      icon={PhoneIcon}
      isEmpty={telefonos.length === 0}
      loading={loading}
      title="Teléfonos"
      onRetry={onRetry}
    >
      <ul className="flex flex-col divide-y divide-divider">
        {telefonos.map((t) => {
          const operador = normalizaOperador(t.operador);
          const estilo = OPERADOR_ESTILOS[operador] ?? "border-default-300 bg-default-100 text-default-600";
          const periodo = formatPeriodo(t.periodo);

          return (
            <li key={t.telefono} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    className="whitespace-nowrap font-mono text-sm font-semibold tabular-nums text-foreground transition-colors hover:text-primary"
                    href={`tel:+51${t.telefono}`}
                  >
                    {formatNumero(t.telefono)}
                  </a>

                  {operador && (
                    <span className={clsx("rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase", estilo)}>
                      {operador}
                    </span>
                  )}
                </div>

                <p className="mt-0.5 truncate text-[11px] text-default-400">
                  {[t.plan, t.empresa, periodo && `últ. ${periodo}`, t.registros > 1 && `${t.registros} registros`]
                    .filter(Boolean)
                    .join(" · ") || "Sin detalle adicional"}
                </p>
              </div>

              <Button
                isIconOnly
                aria-label={`Copiar ${t.telefono}`}
                className="flex-shrink-0 text-default-400"
                size="sm"
                variant="light"
                onPress={() => handleCopy(t.telefono)}
              >
                <svg
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <rect height="13" rx="2" width="13" x="9" y="9" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              </Button>
            </li>
          );
        })}
      </ul>
    </DetailSection>
  );
}
