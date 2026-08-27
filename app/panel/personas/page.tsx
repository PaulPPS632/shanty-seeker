"use client";

import { useEffect, useMemo, useState } from "react";
import { Input } from "@heroui/input";
import { Button } from "@heroui/button";
import { addToast } from "@heroui/toast";
import clsx from "clsx";

import { Person } from "@/types";
import { ChevronDownIcon } from "@/components/icons";
import { useFavorites } from "@/utils/favorites-context";
import { ENVIRONMENT } from "@/environment/environment";
import { computeAge, ubigeoParts } from "@/utils/person";
import { PersonCard } from "@/components/person-card";
import posthog from "posthog-js";

const relativeTime = (ts: number, now: number) => {
  const diffSec = Math.floor((now - ts) / 1000);
  if (diffSec < 45) return "hace instantes";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `hace ${diffH} h`;
  return `hace ${Math.floor(diffH / 24)} d`;
};

const PER_PAGE_OPTIONS = [5, 10, 20, 50];

const SORT_OPTIONS = [
  { value: "nombre_asc", label: "Nombre A-Z" },
  { value: "nombre_desc", label: "Nombre Z-A" },
  { value: "edad_desc", label: "Edad (mayor a menor)" },
  { value: "edad_asc", label: "Edad (menor a mayor)" },
];

export default function PersonasPage() {
  const [filters, setFilters] = useState({ dni: "", nombres: "", paterno: "", materno: "" });
  const [results, setResults] = useState<Person[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [photoLoading, setPhotoLoading] = useState<Record<string, boolean>>({});
  const [lastQueryAt, setLastQueryAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [departamento, setDepartamento] = useState("");
  const [provincia, setProvincia] = useState("");
  const [distrito, setDistrito] = useState("");
  const [edadMin, setEdadMin] = useState("");
  const [edadMax, setEdadMax] = useState("");
  const [sexo, setSexo] = useState<"todos" | "M" | "F">("todos");
  const [sortBy, setSortBy] = useState("nombre_asc");

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [perPage, setPerPage] = useState(5);
  const [page, setPage] = useState(1);

  const { isFavorite, toggleFavorite } = useFavorites();

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const resetAdvancedFilters = () => {
    setDepartamento("");
    setProvincia("");
    setDistrito("");
    setEdadMin("");
    setEdadMax("");
    setSexo("todos");
    setSortBy("nombre_asc");
    setPage(1);
  };

  const activeAdvancedCount = [
    departamento,
    provincia,
    distrito,
    edadMin,
    edadMax,
    sexo !== "todos" ? sexo : "",
  ].filter(Boolean).length;

  const handleSearch = async () => {
    setLoading(true);
    setError("");
    setResults([]);
    setSelected(new Set());
    resetAdvancedFilters();
    try {
      const queryParams = new URLSearchParams();
      if (filters.dni) queryParams.append("dni", filters.dni);
      if (filters.nombres) queryParams.append("nombres", filters.nombres);
      if (filters.paterno) queryParams.append("paterno", filters.paterno);
      if (filters.materno) queryParams.append("materno", filters.materno);

      const queryString = queryParams.toString();
      if (!queryString) {
        setLoading(false);
        return;
      }

      const searchType = filters.dni && (filters.nombres || filters.paterno || filters.materno)
        ? "mixed"
        : filters.dni
        ? "dni_only"
        : "name_only";

      posthog.capture("person_searched", {
        search_type: searchType,
        has_dni: Boolean(filters.dni),
        has_nombres: Boolean(filters.nombres),
        has_paterno: Boolean(filters.paterno),
        has_materno: Boolean(filters.materno),
      });

      const response = await fetch(`${ENVIRONMENT.BACK}/api/padron/search?${queryString}`);
      if (!response.ok) {
        posthog.capture("search_failed", { error_status: response.status });
        throw new Error(`Error ${response.status}`);
      }
      const data = await response.json();
      const resultsData = Array.isArray(data) ? data : data ? [data] : [];
      setResults(resultsData);
      setLastQueryAt(Date.now());
      posthog.capture("search_results_received", {
        result_count: resultsData.length,
        search_type: searchType,
      });
    } catch (err) {
      posthog.captureException(err);
      console.error(err);
      setError("Error al buscar. Verifique el backend.");
    } finally {
      setLoading(false);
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
      const data = await response.json();
      const photoBase64 = data.foto || data.image || (typeof data === "string" ? data : null);
      if (photoBase64) {
        setResults((prev) => prev.map((p) => (p.dni === dni ? { ...p, foto: photoBase64 } : p)));
        posthog.capture("person_photo_loaded");
      }
    } catch (err) {
      posthog.captureException(err);
      console.error(err);
    } finally {
      setPhotoLoading((prev) => ({ ...prev, [dni]: false }));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSearch();
  };

  const handleCopyDni = async (dni: string) => {
    try {
      await navigator.clipboard.writeText(dni);
      addToast({ title: "DNI copiado", description: dni, color: "success" });
    } catch {
      addToast({ title: "No se pudo copiar el DNI", color: "danger" });
    }
  };

  const departamentos = useMemo(() => {
    const set = new Set<string>();
    results.forEach((p) => { const [dep] = ubigeoParts(p.ubigeo_desc); if (dep) set.add(dep); });
    return Array.from(set).sort();
  }, [results]);

  const provincias = useMemo(() => {
    const set = new Set<string>();
    results.forEach((p) => {
      const [dep, prov] = ubigeoParts(p.ubigeo_desc);
      if (prov && (!departamento || dep === departamento)) set.add(prov);
    });
    return Array.from(set).sort();
  }, [results, departamento]);

  const distritos = useMemo(() => {
    const set = new Set<string>();
    results.forEach((p) => {
      const [dep, prov, dist] = ubigeoParts(p.ubigeo_desc);
      if (dist && (!departamento || dep === departamento) && (!provincia || prov === provincia)) set.add(dist);
    });
    return Array.from(set).sort();
  }, [results, departamento, provincia]);

  const filteredSorted = useMemo(() => {
    const filtered = results.filter((p) => {
      const [dep, prov, dist] = ubigeoParts(p.ubigeo_desc);
      if (departamento && dep !== departamento) return false;
      if (provincia && prov !== provincia) return false;
      if (distrito && dist !== distrito) return false;

      const age = computeAge(p.fecha_nac);
      if (edadMin && (age === null || age < Number(edadMin))) return false;
      if (edadMax && (age === null || age > Number(edadMax))) return false;

      if (sexo !== "todos") {
        if (!p.sexo) return false;
        const s = p.sexo.toUpperCase().startsWith("M") ? "M" : "F";
        if (s !== sexo) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === "nombre_asc") return `${a.nombres} ${a.paterno}`.localeCompare(`${b.nombres} ${b.paterno}`);
      if (sortBy === "nombre_desc") return `${b.nombres} ${b.paterno}`.localeCompare(`${a.nombres} ${a.paterno}`);
      const ageA = computeAge(a.fecha_nac) ?? -1;
      const ageB = computeAge(b.fecha_nac) ?? -1;
      return sortBy === "edad_desc" ? ageB - ageA : ageA - ageB;
    });

    return sorted;
  }, [results, departamento, provincia, distrito, edadMin, edadMax, sexo, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pageResults = filteredSorted.slice((safePage - 1) * perPage, safePage * perPage);

  const allPageSelected = pageResults.length > 0 && pageResults.every((p) => selected.has(p.dni));

  const toggleSelected = (dni: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(dni)) next.delete(dni);
      else next.add(dni);
      return next;
    });
  };

  const toggleSelectAllPage = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allPageSelected) pageResults.forEach((p) => next.delete(p.dni));
      else pageResults.forEach((p) => next.add(p.dni));
      return next;
    });
  };

  return (
    <section className="min-h-screen px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold tracking-widest text-default-500">MÓDULO</p>
            <h1 className="text-3xl font-bold">Personas</h1>
          </div>
          {lastQueryAt && (
            <p className="pt-1 text-xs text-default-500">Última consulta {relativeTime(lastQueryAt, now)}</p>
          )}
        </div>

        <div className="rounded-lg border border-divider p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]" onKeyDown={handleKeyDown}>
            <Input label="DNI" placeholder="61782030" value={filters.dni} onValueChange={(val) => setFilters((prev) => ({ ...prev, dni: val }))} variant="bordered" />
            <Input label="Nombres" placeholder="Ingrese nombres" value={filters.nombres} onValueChange={(val) => setFilters((prev) => ({ ...prev, nombres: val }))} variant="bordered" />
            <Input label="Apellido paterno" placeholder="Paterno" value={filters.paterno} onValueChange={(val) => setFilters((prev) => ({ ...prev, paterno: val }))} variant="bordered" />
            <Input label="Apellido materno" placeholder="Materno" value={filters.materno} onValueChange={(val) => setFilters((prev) => ({ ...prev, materno: val }))} variant="bordered" />
            <Button color="primary" isLoading={loading} onPress={handleSearch} className="w-full self-end px-8 lg:w-auto">
              Buscar
            </Button>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-divider pt-3">
            <button
              className="flex items-center gap-1.5 text-sm text-default-400 transition-colors hover:text-foreground"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <ChevronDownIcon size={12} className={clsx("transition-transform", showAdvanced && "rotate-180")} />
              Filtros avanzados
              <span className="text-default-500">{activeAdvancedCount > 0 ? `${activeAdvancedCount} activos` : "ninguno activo"}</span>
            </button>
            {activeAdvancedCount > 0 && (
              <button className="text-xs text-default-500 hover:text-foreground" onClick={resetAdvancedFilters}>
                Limpiar filtros
              </button>
            )}
          </div>

          {showAdvanced && (
            <div className="mt-4 grid grid-cols-1 gap-4 border-t border-divider pt-4 md:grid-cols-3">
              <SelectField label="Departamento" value={departamento} options={departamentos} onChange={(v) => { setDepartamento(v); setProvincia(""); setDistrito(""); setPage(1); }} />
              <SelectField label="Provincia" value={provincia} options={provincias} onChange={(v) => { setProvincia(v); setDistrito(""); setPage(1); }} />
              <SelectField label="Distrito" value={distrito} options={distritos} onChange={(v) => { setDistrito(v); setPage(1); }} />

              <div>
                <p className="mb-1.5 text-xs text-default-500">Rango de edad</p>
                <div className="flex items-center gap-2">
                  <input type="number" min={0} placeholder="18" value={edadMin} onChange={(e) => { setEdadMin(e.target.value); setPage(1); }} className="w-full rounded-md border border-default-300 bg-transparent px-3 py-2 text-sm text-foreground outline-none placeholder:text-default-500" />
                  <span className="text-xs text-default-500">a</span>
                  <input type="number" min={0} placeholder="65" value={edadMax} onChange={(e) => { setEdadMax(e.target.value); setPage(1); }} className="w-full rounded-md border border-default-300 bg-transparent px-3 py-2 text-sm text-foreground outline-none placeholder:text-default-500" />
                  <span className="whitespace-nowrap text-xs text-default-500">años</span>
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs text-default-500">Sexo</p>
                <div className="flex w-fit rounded-md border border-default-300 p-0.5">
                  {([["todos", "Todos"], ["M", "Masculino"], ["F", "Femenino"]] as const).map(([value, label]) => (
                    <button
                      key={value}
                      className={clsx(
                        "rounded px-3 py-1.5 text-xs font-medium transition-colors",
                        sexo === value ? "bg-foreground text-background" : "text-default-400 hover:text-foreground",
                      )}
                      onClick={() => { setSexo(value); setPage(1); }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs text-default-500">Ordenar por</p>
                <select
                  className="w-full rounded-md border border-default-300 bg-transparent px-3 py-2 text-sm text-foreground outline-none"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-content1">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {error && <div className="rounded-lg border border-danger-200 bg-danger-50 p-4 text-center text-danger">{error}</div>}

        {results.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-semibold">{filteredSorted.length} resultados</span>
              <label className="flex cursor-pointer items-center gap-2 text-default-400">
                <input type="checkbox" className="h-3.5 w-3.5 accent-foreground" checked={allPageSelected} onChange={toggleSelectAllPage} />
                Seleccionar toda la página
              </label>
            </div>
            <label className="flex items-center gap-2 text-default-400">
              Por página
              <select
                className="rounded-md border border-default-300 bg-transparent px-2 py-1 text-foreground outline-none"
                value={perPage}
                onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}
              >
                {PER_PAGE_OPTIONS.map((n) => (
                  <option key={n} value={n} className="bg-content1">
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="flex flex-col gap-4">
          {pageResults.map((person) => (
            <PersonCard
              key={person.dni}
              person={person}
              selected={selected.has(person.dni)}
              onToggleSelected={toggleSelected}
              favorite={isFavorite(person.dni)}
              onToggleFavorite={toggleFavorite}
              photoLoading={photoLoading[person.dni]}
              onGetPhoto={handleGetPhoto}
              onCopyDni={handleCopyDni}
            />
          ))}

          {results.length > 0 && filteredSorted.length === 0 && (
            <div className="rounded-lg border border-divider p-8 text-center text-sm text-default-500">
              Ningún resultado coincide con los filtros avanzados.
            </div>
          )}
        </div>

        {filteredSorted.length > perPage && (
          <div className="flex items-center justify-center gap-4 text-sm">
            <button className="text-default-400 hover:text-foreground disabled:opacity-30" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
              Anterior
            </button>
            <span className="text-default-500">Página {safePage} de {totalPages}</span>
            <button className="text-default-400 hover:text-foreground disabled:opacity-30" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>
              Siguiente
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function SelectField({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-xs text-default-500">{label}</p>
      <select
        className="w-full rounded-md border border-default-300 bg-transparent px-3 py-2 text-sm text-foreground outline-none"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="" className="bg-content1">Todos</option>
        {options.map((opt) => (
          <option key={opt} value={opt} className="bg-content1">
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}
