"use client";

import { useCallback, useEffect, useState } from "react";
import NextLink from "next/link";
import { Input } from "@heroui/input";
import { Button } from "@heroui/button";
import { Skeleton } from "@heroui/skeleton";
import { addToast } from "@heroui/toast";
import posthog from "posthog-js";

import { EmpresaFila, FichaRuc, ListadoEmpresas } from "@/types";
import { BuildingIcon, SearchIcon } from "@/components/icons";
import { CondicionChip, EstadoChip } from "@/components/empresa-chips";
import { ENVIRONMENT } from "@/environment/environment";

const POR_PAGINA = 20;

const soloDigitos = (v: string) => v.replace(/\D/g, "");

const fechaCorta = (iso: string) => {
  const d = new Date(iso);

  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });
};

export default function EmpresasPage() {
  const [consulta, setConsulta] = useState("");
  const [ficha, setFicha] = useState<FichaRuc | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState("");

  const [listado, setListado] = useState<ListadoEmpresas | null>(null);
  const [page, setPage] = useState(1);
  const [cargandoListado, setCargandoListado] = useState(true);

  const digitos = soloDigitos(consulta);
  const esRuc = digitos.length === 11;

  const cargarListado = useCallback(async (pagina: number, q: string) => {
    setCargandoListado(true);
    try {
      const params = new URLSearchParams({ limite: String(POR_PAGINA), offset: String((pagina - 1) * POR_PAGINA) });

      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(`${ENVIRONMENT.BACK}/api/empresas?${params}`);

      if (!res.ok) throw new Error(`Error ${res.status}`);
      setListado(await res.json());
      setPage(pagina);
    } catch (err) {
      posthog.captureException(err);
    } finally {
      setCargandoListado(false);
    }
  }, []);

  useEffect(() => {
    cargarListado(1, "");
  }, [cargarListado]);

  // Consulta puntual por RUC. El backend responde desde la tabla `empresas`
  // si ya estaba guardada; solo sale a SUNAT la primera vez.
  const consultarRuc = async () => {
    if (!esRuc) return;
    setBuscando(true);
    setError("");
    setFicha(null);
    posthog.capture("ruc_searched");

    try {
      const res = await fetch(`${ENVIRONMENT.BACK}/api/ruc/${digitos}`);
      const cuerpo = await res.json();

      if (!res.ok) throw new Error(cuerpo?.error || `Error ${res.status}`);

      setFicha(cuerpo);
      posthog.capture("ruc_found", { origen: res.headers.get("X-Origen") ?? "?" });
      // La consulta pudo haber insertado un RUC nuevo: refrescar el listado.
      cargarListado(1, "");
    } catch (err: any) {
      posthog.captureException(err);
      setError(err.message || "No se pudo consultar el RUC.");
    } finally {
      setBuscando(false);
    }
  };

  const copiar = async (texto: string, titulo: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      addToast({ title: titulo, description: texto, color: "success" });
    } catch {
      addToast({ title: "No se pudo copiar", color: "danger" });
    }
  };

  const totalPages = listado ? Math.max(1, Math.ceil(listado.total / (listado.limite || POR_PAGINA))) : 1;

  return (
    <section className="min-h-screen px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <div>
          <p className="text-[11px] font-semibold tracking-widest text-default-500">MÓDULO</p>
          <h1 className="text-3xl font-bold">Empresas</h1>
        </div>

        {/* ---------- Consulta por RUC ---------- */}
        <div className="rounded-lg border border-divider p-4 sm:p-5">
          <div
            className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]"
            onKeyDown={(e) => {
              if (e.key === "Enter" && esRuc) consultarRuc();
            }}
          >
            <Input
              label="RUC"
              placeholder="20498542264"
              startContent={<BuildingIcon className="text-default-400" size={13} />}
              value={consulta}
              variant="bordered"
              onValueChange={setConsulta}
            />
            <Button className="w-full self-end px-8 sm:w-auto" color="primary" isDisabled={!esRuc} isLoading={buscando} onPress={consultarRuc}>
              Consultar
            </Button>
          </div>

          <p className="mt-3 border-t border-divider pt-3 text-xs text-default-400">
            Se consulta a SUNAT solo la primera vez; después la ficha sale de la base local.
            {consulta && !esRuc && <span className="ml-1 text-warning">El RUC tiene 11 dígitos ({digitos.length}).</span>}
          </p>
        </div>

        {error && <div className="rounded-lg border border-danger-200 bg-danger-50 p-4 text-center text-danger">{error}</div>}

        {/* ---------- Resultado de la consulta ---------- */}
        {ficha && (
          <div className="rounded-lg border border-divider p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-bold uppercase tracking-tight">{ficha.razonSocial}</h2>
                <button
                  className="mt-1 font-mono text-sm tabular-nums text-default-500 transition-colors hover:text-foreground"
                  onClick={() => copiar(ficha.ruc, "RUC copiado")}
                >
                  {ficha.ruc}
                </button>
                <div className="mt-2 flex flex-wrap gap-2">
                  <EstadoChip estado={ficha.estado} />
                  <CondicionChip condicion={ficha.condicion} />
                </div>
                {ficha.domicilioFiscal && <p className="mt-2 text-xs text-default-400">{ficha.domicilioFiscal}</p>}
              </div>
              <Button as={NextLink} className="bg-foreground text-background" href={`/panel/empresas/${ficha.ruc}`} size="sm">
                Ver ficha completa
              </Button>
            </div>
          </div>
        )}

        {/* ---------- Empresas ya consultadas ---------- */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold tracking-tight">
              Empresas consultadas
              {listado && (
                <span className="ml-2 rounded-full bg-default-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-default-600">
                  {listado.total}
                </span>
              )}
            </h2>
            <div className="w-full sm:w-72">
              <Input
                placeholder="Filtrar por RUC o razón social"
                size="sm"
                startContent={<SearchIcon className="text-default-400" size={12} />}
                variant="bordered"
                onValueChange={(v) => cargarListado(1, v)}
              />
            </div>
          </div>

          {cargandoListado ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-16 rounded-lg" />
              ))}
            </div>
          ) : !listado || listado.resultados.length === 0 ? (
            <div className="rounded-lg border border-divider p-8 text-center text-sm text-default-500">
              Todavía no se ha consultado ninguna empresa. Cada RUC que consultes queda guardado acá.
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {listado.resultados.map((e: EmpresaFila) => (
                <li key={e.ruc}>
                  <NextLink
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-divider p-4 transition-colors hover:border-foreground/40"
                    href={`/panel/empresas/${e.ruc}`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold uppercase">{e.razon_social || "—"}</p>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-default-400">{e.ruc}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <EstadoChip estado={e.estado} />
                      <CondicionChip condicion={e.condicion} />
                    </div>
                    <span className="text-[11px] text-default-400">{fechaCorta(e.consultado_en)}</span>
                  </NextLink>
                </li>
              ))}
            </ul>
          )}

          {listado && totalPages > 1 && (
            <div className="flex items-center justify-center gap-4 text-sm">
              <button
                className="text-default-400 hover:text-foreground disabled:opacity-30"
                disabled={page <= 1}
                onClick={() => cargarListado(page - 1, "")}
              >
                Anterior
              </button>
              <span className="tabular-nums text-default-500">
                {page} / {totalPages}
              </span>
              <button
                className="text-default-400 hover:text-foreground disabled:opacity-30"
                disabled={page >= totalPages}
                onClick={() => cargarListado(page + 1, "")}
              >
                Siguiente
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
