"use client";

import { useCallback, useEffect, useState } from "react";
import NextLink from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@heroui/button";
import { Spinner } from "@heroui/spinner";
import { addToast } from "@heroui/toast";
import posthog from "posthog-js";

import { FichaRuc } from "@/types";
import { ArrowLeftIcon } from "@/components/icons";
import { Field } from "@/components/person-field";
import { CondicionChip, EstadoChip } from "@/components/empresa-chips";
import { ENVIRONMENT } from "@/environment/environment";

export default function EmpresaDetallePage() {
  const params = useParams<{ ruc: string }>();
  const ruc = decodeURIComponent(params.ruc);

  const [ficha, setFicha] = useState<FichaRuc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [origen, setOrigen] = useState<string | null>(null);
  const [refrescando, setRefrescando] = useState(false);

  const cargar = useCallback(
    async (refrescar: boolean) => {
      if (refrescar) setRefrescando(true);
      else setLoading(true);
      setError("");

      try {
        const url = `${ENVIRONMENT.BACK}/api/ruc/${encodeURIComponent(ruc)}${refrescar ? "?refrescar=1" : ""}`;
        const res = await fetch(url);
        const cuerpo = await res.json();

        if (!res.ok) throw new Error(cuerpo?.error || `Error ${res.status}`);

        setFicha(cuerpo);
        setOrigen(res.headers.get("X-Origen"));
        if (refrescar) addToast({ title: "Ficha actualizada desde SUNAT", color: "success" });
      } catch (err: any) {
        posthog.captureException(err);
        setError(err.message || "No se pudo obtener la ficha.");
        if (refrescar) addToast({ title: "No se pudo actualizar", description: err.message, color: "danger" });
      } finally {
        setLoading(false);
        setRefrescando(false);
      }
    },
    [ruc],
  );

  useEffect(() => {
    cargar(false);
  }, [cargar]);

  const copiar = async (texto: string, titulo: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      addToast({ title: titulo, description: texto, color: "success" });
    } catch {
      addToast({ title: "No se pudo copiar", color: "danger" });
    }
  };

  if (loading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-default-400">Consultando RUC…</p>
      </div>
    );
  }

  if (error || !ficha) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6">
        <h1 className="text-xl font-bold text-foreground">Empresa no encontrada</h1>
        <p className="max-w-md text-center text-sm text-default-400">{error || "Verifique el RUC e intente nuevamente."}</p>
        <Button as={NextLink} href="/panel/empresas" size="sm" variant="bordered">
          Volver a Empresas
        </Button>
      </div>
    );
  }

  const principal = ficha.actividadesEconomicas.find((a) => a.tipo === "Principal");
  const secundarias = ficha.actividadesEconomicas.filter((a) => a.tipo !== "Principal");

  return (
    <section className="min-h-screen px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <NextLink
          className="flex w-fit items-center gap-1.5 text-sm text-default-400 transition-colors hover:text-foreground"
          href="/panel/empresas"
        >
          <ArrowLeftIcon size={12} />
          Volver a Empresas
        </NextLink>

        {/* ---------- Cabecera ---------- */}
        <div className="rounded-lg border border-divider">
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold uppercase leading-tight tracking-tight sm:text-3xl">{ficha.razonSocial}</h1>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  className="rounded-full border border-foreground/20 bg-foreground/5 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-foreground"
                  title="Copiar RUC"
                  onClick={() => copiar(ficha.ruc, "RUC copiado")}
                >
                  {ficha.ruc}
                </button>
                <EstadoChip estado={ficha.estado} />
                <CondicionChip condicion={ficha.condicion} />
                {ficha.tipoContribuyente && (
                  <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                    {ficha.tipoContribuyente}
                  </span>
                )}
              </div>

              {ficha.domicilioFiscal && <p className="mt-2.5 text-xs text-default-400">{ficha.domicilioFiscal}</p>}
            </div>

            <div className="flex flex-shrink-0 flex-col gap-2 sm:w-44">
              <Button isLoading={refrescando} size="sm" variant="bordered" onPress={() => cargar(true)}>
                Actualizar de SUNAT
              </Button>
              {origen && (
                <p className="text-center text-[11px] text-default-400">
                  {origen === "db" ? "desde base local" : "recién consultado"}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-4 border-t border-divider p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
            <Field label="Nombre comercial" value={ficha.nombreComercial} />
            <Field label="Inscripción" value={ficha.fechaInscripcion} />
            <Field label="Inicio de actividades" value={ficha.fechaInicioActividades} />
            <Field label="Sistema de emisión" value={ficha.sistemaEmisionComprobante} />
            <Field label="Contabilidad" value={ficha.sistemaContabilidad} />
            <Field label="Comercio exterior" value={ficha.actividadComercioExterior} />
          </div>
        </div>

        {/* ---------- Actividades economicas ---------- */}
        <section className="rounded-lg border border-divider">
          <header className="border-b border-divider px-4 py-3">
            <h2 className="text-sm font-semibold tracking-tight">Actividades económicas</h2>
          </header>
          <div className="p-4">
            {ficha.actividadesEconomicas.length === 0 ? (
              <p className="text-sm text-default-400">Sin actividades registradas.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-divider">
                {[...(principal ? [principal] : []), ...secundarias].map((a, i) => (
                  <li key={`${a.ciiu}-${i}`} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="mt-0.5 rounded-full border border-default-300 bg-default-100 px-2 py-0.5 font-mono text-[10px] tabular-nums text-default-600">
                      {a.ciiu || "—"}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm text-foreground">{a.descripcion}</p>
                      <p className="mt-0.5 text-[11px] uppercase text-default-400">
                        {a.tipo}
                        {a.orden !== null && ` ${a.orden}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* ---------- Comprobantes ---------- */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-lg border border-divider">
            <header className="border-b border-divider px-4 py-3">
              <h2 className="text-sm font-semibold tracking-tight">Comprobantes de pago</h2>
            </header>
            <div className="p-4">
              {ficha.comprobantesPago.length === 0 ? (
                <p className="text-sm text-default-400">Ninguno autorizado.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {ficha.comprobantesPago.map((c) => (
                    <li
                      key={c}
                      className="rounded-full border border-default-300 bg-default-100 px-2.5 py-0.5 text-[11px] text-default-600"
                    >
                      {c}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="rounded-lg border border-divider">
            <header className="flex items-center gap-2 border-b border-divider px-4 py-3">
              <h2 className="text-sm font-semibold tracking-tight">Emisión electrónica</h2>
              {ficha.emisorElectronicoDesde && (
                <span className="ml-auto text-[11px] text-default-400">desde {ficha.emisorElectronicoDesde}</span>
              )}
            </header>
            <div className="flex flex-col gap-3 p-4">
              {ficha.comprobantesElectronicos.length === 0 && ficha.sistemaEmisionElectronica.length === 0 ? (
                <p className="text-sm text-default-400">No es emisor electrónico.</p>
              ) : (
                <>
                  {ficha.comprobantesElectronicos.length > 0 && (
                    <ul className="flex flex-col divide-y divide-divider">
                      {ficha.comprobantesElectronicos.map((c, i) => (
                        <li key={`${c.tipo}-${i}`} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                          <span className="text-sm text-foreground">{c.tipo}</span>
                          {c.desde && <span className="text-[11px] text-default-400">desde {c.desde}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {ficha.afiliadoPleDesde && (
                    <p className="text-[11px] text-default-400">Afiliado al PLE desde {ficha.afiliadoPleDesde}</p>
                  )}
                </>
              )}
            </div>
          </section>
        </div>

        {ficha.padrones.length > 0 && (
          <section className="rounded-lg border border-divider">
            <header className="border-b border-divider px-4 py-3">
              <h2 className="text-sm font-semibold tracking-tight">Padrones</h2>
            </header>
            <ul className="flex flex-wrap gap-2 p-4">
              {ficha.padrones.map((p) => (
                <li key={p} className="rounded-full border border-default-300 bg-default-100 px-2.5 py-0.5 text-[11px] text-default-600">
                  {p}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </section>
  );
}
