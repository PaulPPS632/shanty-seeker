"use client";

import { useCallback, useEffect, useState } from "react";
import { Input } from "@heroui/input";
import { Button } from "@heroui/button";
import { addToast } from "@heroui/toast";
import clsx from "clsx";
import posthog from "posthog-js";

import { BusquedaPersonas, OrdenPersonas, Person, UbigeoItem } from "@/types";
import { ChevronDownIcon } from "@/components/icons";
import { useFavorites } from "@/utils/favorites-context";
import { ENVIRONMENT } from "@/environment/environment";
import { PersonCard } from "@/components/person-card";

const relativeTime = (ts: number, now: number) => {
  const diffSec = Math.floor((now - ts) / 1000);

  if (diffSec < 45) return "hace instantes";
  const diffMin = Math.floor(diffSec / 60);

  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);

  if (diffH < 24) return `hace ${diffH} h`;

  return `hace ${Math.floor(diffH / 24)} d`;
};

const PER_PAGE_OPTIONS = [10, 20, 50, 100];

const SORT_OPTIONS: { value: OrdenPersonas; label: string }[] = [
  { value: "nombre_asc", label: "Nombre A-Z" },
  { value: "nombre_desc", label: "Nombre Z-A" },
  { value: "edad_desc", label: "Edad (mayor a menor)" },
  { value: "edad_asc", label: "Edad (menor a mayor)" },
];

// Ordenar por nombre recorre el indice ya ordenado y corta en el LIMIT (~ms).
// Ordenar por edad obliga a un sort del conjunto filtrado: con un departamento
// entero midio ~1.8 s. Se avisa en la UI en vez de esconderlo.
const ORDEN_LENTO: OrdenPersonas[] = ["edad_asc", "edad_desc"];

const VACIO = {
  dni: "",
  nombres: "",
  paterno: "",
  materno: "",
  departamento_id: "",
  provincia_id: "",
  distrito_id: "",
  edadMin: "",
  edadMax: "",
};

export default function PersonasPage() {
  const [filters, setFilters] = useState({ ...VACIO });
  const [orden, setOrden] = useState<OrdenPersonas>("nombre_asc");
  const [perPage, setPerPage] = useState(20);

  const [data, setData] = useState<BusquedaPersonas | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastQueryAt, setLastQueryAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [departamentos, setDepartamentos] = useState<UbigeoItem[]>([]);
  const [provincias, setProvincias] = useState<UbigeoItem[]>([]);
  const [distritos, setDistritos] = useState<UbigeoItem[]>([]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [photoLoading, setPhotoLoading] = useState<Record<string, boolean>>({});

  const { isFavorite, toggleFavorite } = useFavorites();

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);

    return () => clearInterval(id);
  }, []);

  // ---------- catalogos de ubigeo (selects en cascada) ----------
  useEffect(() => {
    fetch(`${ENVIRONMENT.BACK}/api/ubigeo/departamentos`)
      .then((r) => r.json())
      .then((d) => setDepartamentos(Array.isArray(d) ? d : []))
      .catch((err) => posthog.captureException(err));
  }, []);

  useEffect(() => {
    if (!filters.departamento_id) {
      setProvincias([]);

      return;
    }
    fetch(`${ENVIRONMENT.BACK}/api/ubigeo/provincias?departamento_id=${filters.departamento_id}`)
      .then((r) => r.json())
      .then((d) => setProvincias(Array.isArray(d) ? d : []))
      .catch((err) => posthog.captureException(err));
  }, [filters.departamento_id]);

  useEffect(() => {
    if (!filters.provincia_id) {
      setDistritos([]);

      return;
    }
    fetch(`${ENVIRONMENT.BACK}/api/ubigeo/distritos?provincia_id=${filters.provincia_id}`)
      .then((r) => r.json())
      .then((d) => setDistritos(Array.isArray(d) ? d : []))
      .catch((err) => posthog.captureException(err));
  }, [filters.provincia_id]);

  const setFilter = (campo: keyof typeof VACIO, valor: string) =>
    setFilters((prev) => ({ ...prev, [campo]: valor }));

  const activeAdvancedCount = [
    filters.departamento_id,
    filters.provincia_id,
    filters.distrito_id,
    filters.edadMin,
    filters.edadMax,
  ].filter(Boolean).length;

  const hayFiltro = Object.values(filters).some(Boolean);

  // ---------- busqueda ----------
  // Todo el filtrado, orden y paginado ocurre en el backend; la pagina ya no
  // recorta resultados en el cliente.
  const buscar = useCallback(
    async (pagina: number) => {
      if (!hayFiltro) return;

      setLoading(true);
      setError("");
      setSelected(new Set());

      const cuerpo = {
        dni: filters.dni || undefined,
        nombres: filters.nombres || undefined,
        paterno: filters.paterno || undefined,
        materno: filters.materno || undefined,
        departamento_id: filters.departamento_id || undefined,
        provincia_id: filters.provincia_id || undefined,
        distrito_id: filters.distrito_id || undefined,
        edadMin: filters.edadMin || undefined,
        edadMax: filters.edadMax || undefined,
        orden,
        limite: perPage,
        offset: (pagina - 1) * perPage,
      };

      posthog.capture("person_searched", {
        has_dni: Boolean(filters.dni),
        has_nombre: Boolean(filters.nombres || filters.paterno || filters.materno),
        has_ubigeo: Boolean(filters.departamento_id || filters.provincia_id || filters.distrito_id),
        has_edad: Boolean(filters.edadMin || filters.edadMax),
        orden,
      });

      try {
        const res = await fetch(`${ENVIRONMENT.BACK}/api/padron/search`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cuerpo),
        });

        if (!res.ok) {
          const detalle = await res.json().catch(() => null);

          posthog.capture("search_failed", { error_status: res.status });
          throw new Error(detalle?.error || `Error ${res.status}`);
        }

        const json: BusquedaPersonas = await res.json();

        setData(json);
        setPage(pagina);
        setLastQueryAt(Date.now());
        posthog.capture("search_results_received", { result_count: json.total, capped: json.totalAcotado });
      } catch (err: any) {
        posthog.captureException(err);
        setData(null);
        setError(err.message || "Error al buscar. Verifique el backend.");
      } finally {
        setLoading(false);
      }
    },
    [filters, orden, perPage, hayFiltro],
  );

  // Orden y tamano de pagina se resuelven en el backend, asi que cambiarlos
  // exige repetir la consulta. Solo si ya hubo una busqueda.
  const yaBuscado = data !== null;

  useEffect(() => {
    if (!yaBuscado) return;
    buscar(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orden, perPage]);

  const limpiarFiltros = () => {
    setFilters({ ...VACIO });
    setOrden("nombre_asc");
    setData(null);
    setPage(1);
    setError("");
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
            ? { ...prev, resultados: prev.resultados.map((p) => (p.dni === dni ? { ...p, foto: photoBase64 } : p)) }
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

  const handleCopyDni = async (dni: string) => {
    try {
      await navigator.clipboard.writeText(dni);
      addToast({ title: "DNI copiado", description: dni, color: "success" });
    } catch {
      addToast({ title: "No se pudo copiar el DNI", color: "danger" });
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

  const resultados: Person[] = data?.resultados ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / (data.limite || perPage))) : 1;
  const allPageSelected = resultados.length > 0 && resultados.every((p) => selected.has(p.dni));

  const toggleSelectAllPage = () =>
    setSelected((prev) => {
      const next = new Set(prev);

      if (allPageSelected) resultados.forEach((p) => next.delete(p.dni));
      else resultados.forEach((p) => next.add(p.dni));

      return next;
    });

  return (
    <section className="min-h-screen px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold tracking-widest text-default-500">MÓDULO</p>
            <h1 className="text-3xl font-bold">Personas</h1>
          </div>
          {lastQueryAt && <p className="pt-1 text-xs text-default-500">Última consulta {relativeTime(lastQueryAt, now)}</p>}
        </div>

        <div className="rounded-lg border border-divider p-4 sm:p-5">
          <div
            className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]"
            onKeyDown={(e) => {
              if (e.key === "Enter") buscar(1);
            }}
          >
            <Input label="DNI" placeholder="09338256" value={filters.dni} variant="bordered" onValueChange={(v) => setFilter("dni", v)} />
            <Input label="Nombres" placeholder="Empieza con…" value={filters.nombres} variant="bordered" onValueChange={(v) => setFilter("nombres", v)} />
            <Input label="Apellido paterno" placeholder="Empieza con…" value={filters.paterno} variant="bordered" onValueChange={(v) => setFilter("paterno", v)} />
            <Input label="Apellido materno" placeholder="Empieza con…" value={filters.materno} variant="bordered" onValueChange={(v) => setFilter("materno", v)} />
            <Button className="w-full self-end px-8 lg:w-auto" color="primary" isDisabled={!hayFiltro} isLoading={loading} onPress={() => buscar(1)}>
              Buscar
            </Button>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-divider pt-3">
            <button
              className="flex items-center gap-1.5 text-sm text-default-400 transition-colors hover:text-foreground"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <ChevronDownIcon className={clsx("transition-transform", showAdvanced && "rotate-180")} size={12} />
              Filtros avanzados
              <span className="text-default-500">{activeAdvancedCount > 0 ? `${activeAdvancedCount} activos` : "ninguno activo"}</span>
            </button>
            {(hayFiltro || data) && (
              <button className="text-xs text-default-500 hover:text-foreground" onClick={limpiarFiltros}>
                Limpiar todo
              </button>
            )}
          </div>

          {showAdvanced && (
            <div className="mt-4 grid grid-cols-1 gap-4 border-t border-divider pt-4 md:grid-cols-3">
              <SelectField
                label="Departamento"
                options={departamentos.map((d) => ({ value: d.id, label: d.nombre }))}
                value={filters.departamento_id}
                onChange={(v) => setFilters((prev) => ({ ...prev, departamento_id: v, provincia_id: "", distrito_id: "" }))}
              />
              <SelectField
                disabled={!filters.departamento_id}
                label="Provincia"
                options={provincias.map((p) => ({ value: p.id, label: p.nombre }))}
                value={filters.provincia_id}
                onChange={(v) => setFilters((prev) => ({ ...prev, provincia_id: v, distrito_id: "" }))}
              />
              <SelectField
                disabled={!filters.provincia_id}
                label="Distrito"
                options={distritos.map((d) => ({ value: d.id, label: d.nombre }))}
                value={filters.distrito_id}
                onChange={(v) => setFilter("distrito_id", v)}
              />

              <div>
                <p className="mb-1.5 text-xs text-default-500">Rango de edad</p>
                <div className="flex items-center gap-2">
                  <input
                    className="w-full rounded-md border border-default-300 bg-transparent px-3 py-2 text-sm text-foreground outline-none placeholder:text-default-500"
                    min={0}
                    placeholder="18"
                    type="number"
                    value={filters.edadMin}
                    onChange={(e) => setFilter("edadMin", e.target.value)}
                  />
                  <span className="text-xs text-default-500">a</span>
                  <input
                    className="w-full rounded-md border border-default-300 bg-transparent px-3 py-2 text-sm text-foreground outline-none placeholder:text-default-500"
                    min={0}
                    placeholder="65"
                    type="number"
                    value={filters.edadMax}
                    onChange={(e) => setFilter("edadMax", e.target.value)}
                  />
                  <span className="whitespace-nowrap text-xs text-default-500">años</span>
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs text-default-500">Ordenar por</p>
                <select
                  className="w-full rounded-md border border-default-300 bg-transparent px-3 py-2 text-sm text-foreground outline-none"
                  value={orden}
                  onChange={(e) => setOrden(e.target.value as OrdenPersonas)}
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} className="bg-content1" value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {ORDEN_LENTO.includes(orden) && (
                  <p className="mt-1.5 text-[11px] text-warning">Ordenar por edad es más lento en filtros amplios.</p>
                )}
              </div>

              <div className="md:col-span-3">
                <p className="text-[11px] text-default-400">
                  Nombres y apellidos buscan por <span className="text-default-600">inicio de palabra</span>, no por
                  coincidencia parcial. El DNI es exacto (se completan los ceros a la izquierda).
                </p>
              </div>
            </div>
          )}
        </div>

        {error && <div className="rounded-lg border border-danger-200 bg-danger-50 p-4 text-center text-danger">{error}</div>}

        {data && data.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-semibold">
                {data.total.toLocaleString("es-PE")}
                {data.totalAcotado && "+"} resultados
              </span>
              {data.totalAcotado && (
                <span className="rounded-full border border-default-300 bg-default-100 px-2 py-0.5 text-[11px] text-default-500">
                  conteo acotado — afine los filtros
                </span>
              )}
              <label className="flex cursor-pointer items-center gap-2 text-default-400">
                <input checked={allPageSelected} className="h-3.5 w-3.5 accent-foreground" type="checkbox" onChange={toggleSelectAllPage} />
                Seleccionar toda la página
              </label>
            </div>
            <label className="flex items-center gap-2 text-default-400">
              Por página
              <select
                className="rounded-md border border-default-300 bg-transparent px-2 py-1 text-foreground outline-none"
                value={perPage}
                onChange={(e) => {
                  setPerPage(Number(e.target.value));
                  setPage(1);
                }}
              >
                {PER_PAGE_OPTIONS.map((n) => (
                  <option key={n} className="bg-content1" value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="flex flex-col gap-4">
          {resultados.map((person) => (
            <PersonCard
              key={person.dni}
              favorite={isFavorite(person.dni)}
              person={person}
              photoLoading={photoLoading[person.dni]}
              selected={selected.has(person.dni)}
              onCopyDni={handleCopyDni}
              onGetPhoto={handleGetPhoto}
              onToggleFavorite={toggleFavorite}
              onToggleSelected={toggleSelected}
            />
          ))}

          {data && data.total === 0 && !loading && (
            <div className="rounded-lg border border-divider p-8 text-center text-sm text-default-500">
              Ningún resultado para esos filtros.
            </div>
          )}
        </div>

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
              Página {page} de {totalPages}
              {data.totalAcotado && "+"}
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

function SelectField({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs text-default-500">{label}</p>
      <select
        className="w-full rounded-md border border-default-300 bg-transparent px-3 py-2 text-sm text-foreground outline-none disabled:opacity-40"
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option className="bg-content1" value="">
          Todos
        </option>
        {options.map((opt) => (
          <option key={opt.value} className="bg-content1" value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
