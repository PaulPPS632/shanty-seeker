"use client";

import NextLink from "next/link";
import { Button } from "@heroui/button";
import { Skeleton } from "@heroui/skeleton";
import { addToast } from "@heroui/toast";
import posthog from "posthog-js";

import { Empleo } from "@/types";
import { BuildingIcon } from "@/components/icons";
import { DetailSection } from "@/components/detail-section";

const esVigente = (fechaFin?: string | null) => (fechaFin || "").trim().toUpperCase() === "VIGENTE";

// El MTPE manda 'DD/MM/YYYY'; se corta al año para la línea compacta.
const anioDe = (fecha?: string | null) => {
  const partes = (fecha || "").split("/");
  return partes.length === 3 ? partes[2] : fecha || "—";
};

export interface PersonTrabajosProps {
  empleos: Empleo[];
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  /** RUC -> razon social. `undefined` = todavia resolviendose; `null` = no se pudo. */
  nombres?: Record<string, string | null | undefined>;
}

export function PersonTrabajos({ empleos, loading, error, onRetry, nombres = {} }: PersonTrabajosProps) {
  const handleCopyRuc = async (ruc: string) => {
    try {
      await navigator.clipboard.writeText(ruc);
      posthog.capture("ruc_copied");
      addToast({ title: "RUC copiado", description: ruc, color: "success" });
    } catch {
      addToast({ title: "No se pudo copiar el RUC", color: "danger" });
    }
  };

  return (
    <DetailSection
      count={empleos.length}
      emptyLabel="No registra empleos en planilla."
      error={error}
      hint="mtpe · seguro vida ley"
      icon={BuildingIcon}
      isEmpty={empleos.length === 0}
      loading={loading}
      title="Trabajos"
      onRetry={onRetry}
    >
      <ul className="flex flex-col divide-y divide-divider">
        {empleos.map((e, i) => {
          const vigente = esVigente(e.FechaFin);

          return (
            <li key={`${e.RUC_TRABAJO}-${e.FechaInicio}-${i}`} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold tabular-nums text-foreground">{e.RUC_TRABAJO}</span>

                  {vigente ? (
                    <span className="rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[10px] font-medium uppercase text-success">
                      Vigente
                    </span>
                  ) : (
                    <span className="rounded-full border border-default-300 bg-default-100 px-2 py-0.5 text-[10px] font-medium uppercase text-default-500">
                      Cesado
                    </span>
                  )}
                </div>

                <NombreEmpresa ruc={e.RUC_TRABAJO} resuelto={nombres[e.RUC_TRABAJO]} respaldo={e.RazonSocial} />

                <p className="mt-0.5 text-[11px] text-default-400">
                  {vigente ? `desde ${e.FechaInicio}` : `${anioDe(e.FechaInicio)} – ${anioDe(e.FechaFin)}`}
                  {e.Ocupacion && ` · ${e.Ocupacion}`}
                  {e.ActividadEconomica && ` · ${e.ActividadEconomica}`}
                  {!vigente && e.MotivoBaja && ` · baja: ${e.MotivoBaja}`}
                </p>
              </div>

              <Button
                isIconOnly
                aria-label={`Copiar RUC ${e.RUC_TRABAJO}`}
                className="flex-shrink-0 text-default-400"
                size="sm"
                variant="light"
                onPress={() => handleCopyRuc(e.RUC_TRABAJO)}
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

/**
 * Razon social del empleador. El MTPE casi siempre manda `v_razsoc` en null,
 * asi que el nombre viene de la consulta RUC (tabla `empresas`, o SUNAT la
 * primera vez). Mientras resuelve muestra un skeleton en vez de saltar el
 * layout cuando llega el texto.
 */
function NombreEmpresa({
  ruc,
  resuelto,
  respaldo,
}: {
  ruc: string;
  resuelto: string | null | undefined;
  respaldo: string | null;
}) {
  if (resuelto === undefined && !respaldo) {
    return <Skeleton className="mt-1 h-3 w-44 rounded" />;
  }

  const nombre = resuelto ?? respaldo;

  if (!nombre) {
    return <p className="mt-0.5 text-xs italic text-default-400">Razón social no disponible</p>;
  }

  return (
    <NextLink
      className="mt-0.5 block truncate text-xs font-medium uppercase text-default-600 underline-offset-2 transition-colors hover:text-foreground hover:underline"
      href={`/panel/empresas/${ruc}`}
    >
      {nombre}
    </NextLink>
  );
}
