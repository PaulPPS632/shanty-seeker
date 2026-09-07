"use client";

import { useCallback, useState } from "react";
import { Input } from "@heroui/input";
import { Button } from "@heroui/button";
import { addToast } from "@heroui/toast";
import clsx from "clsx";
import posthog from "posthog-js";

import { BusquedaTelefono, PersonaPorTelefono } from "@/types";
import { PhoneIcon } from "@/components/icons";
import { PersonCard } from "@/components/person-card";
import { useFavorites } from "@/utils/favorites-context";
import { ENVIRONMENT } from "@/environment/environment";

const POR_PAGINA = 20;

// Un numero compartido por mas de esto es casi siempre basura de osiptel
// ('999999999' lo tienen 255 personas), no una familia.
const UMBRAL_SOSPECHOSO = 25;

const OPERADOR_ESTILOS: Record<string, string> = {
  claro: "border-danger/30 bg-danger/10 text-danger",
  movistar: "border-primary/30 bg-primary/10 text-primary",
  entel: "border-secondary/30 bg-secondary/10 text-secondary",
  bitel: "border-warning/40 bg-warning/10 text-warning-600",
};

const formatNumero = (telefono: string) =>
  telefono.length === 9 ? `${telefono.slice(0, 3)} ${telefono.slice(3, 6)} ${telefono.slice(6)}` : telefono;

const formatPeriodo = (periodo?: string | null) => {
  if (!periodo) return null;
  const [anio, mes] = periodo.split("/");
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
  const idx = Number(mes) - 1;

  if (!anio || Number.isNaN(idx) || !meses[idx]) return periodo;

  return `${meses[idx]} ${anio}`;
};

const soloDigitos = (valor: string) => valor.replace(/\D/g, "");

export default function TelefonosPage() {
  const [telefono, setTelefono] = useState("");
  const [data, setData] = useState<BusquedaTelefono | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [buscado, setBuscado] = useState(false);
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [photoLoading, setPhotoLoading] = useState<Record<string, boolean>>({});

  const { isFavorite, toggleFavorite } = useFavorites();

  // El backend solo hace coincidencia exacta (el indice btree no sirve para
  // busqueda parcial sobre 80M filas), asi que se exige el numero completo.
  const digitos = soloDigitos(telefono);
  const numeroValido = digitos.length >= 6 && digitos.length <= 12;

  const buscar = useCallback(
    async (pagina: number) => {
      const numero = soloDigitos(telefono);

      if (numero.length < 6 || numero.length > 12) return;

      setLoading(true);
      setError("");
      setSelected(new Set());
      posthog.capture("phone_searched", { digits: numero.length });

      try {
        const params = new URLSearchParams({
          telefono: numero,
          limite: String(POR_PAGINA),
          offset: String((pagina - 1) * POR_PAGINA),
        });
        const res = await fetch(`${ENVIRONMENT.BACK}/api/telefonos/buscar?${params}`);

        if (!res.ok) {
          const detalle = await res.json().catch(() => null);

          throw new Error(detalle?.error || `Error ${res.status}`);
        }

        const json: BusquedaTelefono = await res.json();

        setData(json);
        setPage(pagina);
        setBuscado(true);
        posthog.capture("phone_search_results", { result_count: json.total });
      } catch (err: any) {
        posthog.captureException(err);
        setData(null);
        setBuscado(true);
        setError(err.message || "Error al buscar. Verifique el backend.");
      } finally {
        setLoading(false);
      }
    },
    [telefono],
  );

  const handleCopyDni = async (dni: string) => {
    try {
      await navigator.clipboard.writeText(dni);
      addToast({ title: "DNI copiado", description: dni, color: "success" });
    } catch {
      addToast({ title: "No se pudo copiar el DNI", color: "danger" });
    }
  };

  const handleCopyTelefono = async (numero: string) => {
    try {
      await navigator.clipboard.writeText(numero);
      addToast({ title: "Número copiado", description: formatNumero(numero), color: "success" });
    } catch {
      addToast({ title: "No se pudo copiar el número", color: "danger" });
    }
  };

  const handleGetPhoto = async (dni: string) => {
    setPhotoLoading((prev) => ({ ...prev, [dni]: true }));
    posthog.capture("person_photo_requested");
    try {
      const response = await fetch(`${ENVIRONMENT.BACK}/api/padron/photo-cached/${dni}`);

      if (!response.ok) {
        addToast({ title: "Error al obtener foto", color: "danger" });
        throw new Error("Error");
      }
      const payload = await response.json();
      const photoBase64 = payload.foto || payload.image || (typeof payload === "string" ? payload : null);

      if (photoBase64) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                resultados: prev.resultados.map((r) =>
                  r.persona.dni === dni ? { ...r, persona: { ...r.persona, foto: photoBase64 } } : r,
                ),
              }
            : prev,
        );
        posthog.capture("person_photo_loaded");
      }
    } catch (err) {
      posthog.captureException(err);
      console.error(err);
    } finally {
      setPhotoLoading((prev) => ({ ...prev, [dni]: false }));
    }
  };

  const toggleSelected = (dni: string) => {
    setSelected((prev) => {
      const next = new Set(prev);

      if (next.has(dni)) next.delete(dni);
      else next.add(dni);

      return next;
    });
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / POR_PAGINA)) : 1;
  const sospechoso = data ? data.total > UMBRAL_SOSPECHOSO : false;

  return (
    <section className="min-h-screen px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <div>
          <p className="text-[11px] font-semibold tracking-widest text-default-500">MÓDULO</p>
          <h1 className="text-3xl font-bold">Teléfonos</h1>
        </div>

        {/* ---------- Buscador ---------- */}
        <div className="rounded-lg border border-divider p-4 sm:p-5">
          <div
            className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]"
            onKeyDown={(e) => {
              if (e.key === "Enter" && numeroValido) buscar(1);
            }}
          >
            <Input
              label="Número de teléfono"
              placeholder="953280924"
              startContent={<PhoneIcon className="text-default-400" size={13} />}
              value={telefono}
              variant="bordered"
              onValueChange={setTelefono}
            />
            <Button
              className="w-full self-end px-8 sm:w-auto"
              color="primary"
              isDisabled={!numeroValido}
              isLoading={loading}
              onPress={() => buscar(1)}
            >
              Buscar
            </Button>
          </div>

          <p className="mt-3 border-t border-divider pt-3 text-xs text-default-400">
            Coincidencia exacta: ingrese el número completo. Se aceptan espacios, guiones y prefijo +51.
            {telefono && !numeroValido && (
              <span className="ml-1 text-warning">Faltan dígitos ({digitos.length} de 6 mínimo).</span>
            )}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-danger-200 bg-danger-50 p-4 text-center text-danger">{error}</div>
        )}

        {/* ---------- Resumen de la coincidencia ---------- */}
        {data && data.total > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-divider px-4 py-3">
            <button
              className="font-mono text-lg font-bold tabular-nums text-foreground transition-colors hover:text-primary"
              title="Copiar número"
              onClick={() => handleCopyTelefono(data.telefono)}
            >
              {formatNumero(data.telefono)}
            </button>

            <span className="text-sm text-default-500">
              <span className="font-semibold text-foreground">{data.total}</span>{" "}
              {data.total === 1 ? "persona" : "personas"}
            </span>

            {sospechoso && (
              <span className="rounded-full border border-warning/40 bg-warning/10 px-2.5 py-0.5 text-[11px] font-medium text-warning-600">
                Número compartido — probable registro basura de osiptel
              </span>
            )}

            {totalPages > 1 && (
              <span className="ml-auto text-xs text-default-400">
                Página {page} de {totalPages}
              </span>
            )}
          </div>
        )}

        {buscado && !loading && !error && data?.total === 0 && (
          <div className="rounded-lg border border-divider p-8 text-center text-sm text-default-500">
            Ninguna persona tiene registrado el número {formatNumero(soloDigitos(telefono))}.
          </div>
        )}

        {/* ---------- Resultados ---------- */}
        <div className="flex flex-col gap-4">
          {data?.resultados.map((r: PersonaPorTelefono) => {
            const operador = (r.coincidencia.operador || "").toLowerCase();
            const estilo = OPERADOR_ESTILOS[operador] ?? "border-default-300 bg-default-100 text-default-600";
            const periodo = formatPeriodo(r.coincidencia.periodo);

            return (
              <div key={r.persona.dni} className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2 pl-1 text-[11px] text-default-400">
                  {operador && (
                    <span className={clsx("rounded-full border px-2 py-0.5 font-medium uppercase", estilo)}>
                      {operador}
                    </span>
                  )}
                  {[r.coincidencia.plan, periodo && `últ. ${periodo}`, r.coincidencia.registros > 1 && `${r.coincidencia.registros} registros`]
                    .filter(Boolean)
                    .join(" · ")}
                </div>

                <PersonCard
                  favorite={isFavorite(r.persona.dni)}
                  person={r.persona}
                  photoLoading={photoLoading[r.persona.dni]}
                  selected={selected.has(r.persona.dni)}
                  onCopyDni={handleCopyDni}
                  onGetPhoto={handleGetPhoto}
                  onToggleFavorite={toggleFavorite}
                  onToggleSelected={toggleSelected}
                />
              </div>
            );
          })}
        </div>

        {/* ---------- Paginacion ---------- */}
        {data && totalPages > 1 && (
          <div className="flex items-center justify-center gap-4 text-sm">
            <button
              className="text-default-400 hover:text-foreground disabled:opacity-30"
              disabled={page <= 1 || loading}
              onClick={() => buscar(page - 1)}
            >
              Anterior
            </button>
            <span className="tabular-nums text-default-500">
              {page} / {totalPages}
            </span>
            <button
              className="text-default-400 hover:text-foreground disabled:opacity-30"
              disabled={page >= totalPages || loading}
              onClick={() => buscar(page + 1)}
            >
              Siguiente
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
