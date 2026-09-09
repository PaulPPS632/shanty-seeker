"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import NextLink from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@heroui/button";
import { Spinner } from "@heroui/spinner";
import { addToast } from "@heroui/toast";
import posthog from "posthog-js";

import { Empleo, Person, TelefonoAgrupado } from "@/types";
import { ArrowLeftIcon } from "@/components/icons";
import { Field, Chip } from "@/components/person-field";
import { PersonPhoto } from "@/components/person-photo";
import { PersonTelefonos } from "@/components/person-telefonos";
import { PersonTrabajos } from "@/components/person-trabajos";
import { SharePersonButton } from "@/components/share-person-button";
import { ShareImageButton } from "@/components/share-image-button";
import { useFavorites } from "@/utils/favorites-context";
import { useRecentViews } from "@/utils/recent-views-context";
import { apiFetch } from "@/utils/api-client";
import { formatFecha, computeAge, ubigeoParts } from "@/utils/person";

export default function PersonaDetallePage() {
  const params = useParams<{ id: string }>();
  const dni = decodeURIComponent(params.id);

  const [person, setPerson] = useState<Person | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [photoLoading, setPhotoLoading] = useState(false);

  const [telefonos, setTelefonos] = useState<TelefonoAgrupado[]>([]);
  const [telefonosLoading, setTelefonosLoading] = useState(true);
  const [telefonosError, setTelefonosError] = useState("");

  const [empleos, setEmpleos] = useState<Empleo[]>([]);
  const [empleosLoading, setEmpleosLoading] = useState(true);
  const [empleosError, setEmpleosError] = useState("");
  const [nombresEmpresas, setNombresEmpresas] = useState<Record<string, string | null | undefined>>({});

  // Contenedor que se exporta como imagen.
  const fichaRef = useRef<HTMLDivElement>(null);

  const { isFavorite, toggleFavorite } = useFavorites();
  const { registerView } = useRecentViews();

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError("");

    // Endpoint exacto por DNI. /padron/search usa LIKE, asi que '1234567'
    // tambien matchearia '12345678' y el detalle podria mostrar a otra persona.
    apiFetch(`/api/padron/dni/${encodeURIComponent(dni)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Error ${res.status}`);

        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const found = Array.isArray(data) ? data[0] : data;

        if (!found) throw new Error("Sin resultados");
        setPerson(found);
        registerView(found.dni);
      })
      .catch((err) => {
        if (!active) return;
        posthog.captureException(err);
        setError("No se encontró a la persona solicitada.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dni]);

  // Teléfonos: DB local, responde rápido.
  const cargarTelefonos = useCallback(async () => {
    setTelefonosLoading(true);
    setTelefonosError("");
    try {
      const res = await apiFetch(`/api/telefonos/dni/${encodeURIComponent(dni)}`);

      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data = await res.json();

      setTelefonos(Array.isArray(data) ? data : []);
    } catch (err) {
      posthog.captureException(err);
      setTelefonosError("No se pudieron cargar los teléfonos.");
    } finally {
      setTelefonosLoading(false);
    }
  }, [dni]);

  // Trabajos: API externa del MTPE, lenta. Va en paralelo para no bloquear la ficha.
  const cargarEmpleos = useCallback(async () => {
    setEmpleosLoading(true);
    setEmpleosError("");
    try {
      const res = await apiFetch(`/api/trabajo?dni=${encodeURIComponent(dni)}`);

      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data = await res.json();

      // Cuando no hay planillas el backend responde { Mensaje: "..." }, no un array.
      setEmpleos(Array.isArray(data) ? data : []);
    } catch (err) {
      posthog.captureException(err);
      setEmpleosError("No se pudo consultar el MTPE.");
    } finally {
      setEmpleosLoading(false);
    }
  }, [dni]);

  useEffect(() => {
    cargarTelefonos();
  }, [cargarTelefonos]);

  useEffect(() => {
    cargarEmpleos();
  }, [cargarEmpleos]);

  // El MTPE devuelve el RUC del empleador pero casi nunca la razon social, asi
  // que se resuelve contra /api/ruc. En serie a proposito: el backend serializa
  // las consultas a SUNAT (WAF), y los RUC ya guardados salen de la DB al toque.
  useEffect(() => {
    const rucs = Array.from(new Set(empleos.map((e) => e.RUC_TRABAJO).filter(Boolean)));

    if (rucs.length === 0) return;

    let activo = true;

    (async () => {
      for (const ruc of rucs) {
        if (!activo) return;

        try {
          const res = await apiFetch(`/api/ruc/${encodeURIComponent(ruc)}`);
          const cuerpo = await res.json().catch(() => null);

          if (!activo) return;
          setNombresEmpresas((prev) => ({ ...prev, [ruc]: res.ok ? (cuerpo?.razonSocial ?? null) : null }));
        } catch (err) {
          posthog.captureException(err);
          if (activo) setNombresEmpresas((prev) => ({ ...prev, [ruc]: null }));
        }
      }
    })();

    return () => {
      activo = false;
    };
  }, [empleos]);

  const handleGetPhoto = async () => {
    if (!person) return;
    setPhotoLoading(true);
    posthog.capture("person_photo_requested");
    try {
      const response = await apiFetch(`/api/padron/photo-cached/${person.dni}`);

      if (!response.ok) {
        addToast({ title: "Error al obtener foto", color: "danger" });
        throw new Error("Error");
      }
      const data = await response.json();
      const photoBase64 = data.foto || data.image || (typeof data === "string" ? data : null);

      if (photoBase64) {
        setPerson((prev) => (prev ? { ...prev, foto: photoBase64 } : prev));
        posthog.capture("person_photo_loaded");
      }
    } catch (err) {
      posthog.captureException(err);
      console.error(err);
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleCopyDni = async () => {
    if (!person) return;
    try {
      await navigator.clipboard.writeText(person.dni);
      addToast({ title: "DNI copiado", description: person.dni, color: "success" });
    } catch {
      addToast({ title: "No se pudo copiar el DNI", color: "danger" });
    }
  };

  if (loading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-default-400">Buscando persona…</p>
      </div>
    );
  }

  if (error || !person) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <h1 className="text-xl font-bold text-foreground">Persona no encontrada</h1>
        <p className="text-center text-sm text-default-400">{error || "Verifique el DNI e intente nuevamente."}</p>
        <Button as={NextLink} href="/panel/personas" size="sm" variant="bordered">
          Volver a Personas
        </Button>
      </div>
    );
  }

  const age = computeAge(person.fecha_nac);
  const [dep, prov, dist] = ubigeoParts(person.ubigeo_desc);
  const ubigeoLine = [dep, prov, dist].filter(Boolean).join(" · ") || person.ubigeo_desc || "—";
  const favorite = isFavorite(person.dni);

  return (
    <section className="min-h-screen px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <NextLink
          className="flex w-fit items-center gap-1.5 text-sm text-default-400 transition-colors hover:text-foreground"
          href="/panel/personas"
        >
          <ArrowLeftIcon size={12} />
          Volver a Personas
        </NextLink>

        {/* Lo que entra en la imagen compartida. Los controles de dentro
            llevan data-export-ignore y se excluyen al capturar. */}
        <div ref={fichaRef} className="flex flex-col gap-4">
        {/* ---------- Ficha de identidad ---------- */}
        <div className="rounded-lg border border-divider">
          <div className="flex flex-col gap-5 p-5 sm:flex-row sm:gap-6 sm:p-6">
            <PersonPhoto loading={photoLoading} person={person} size="lg" onRequestPhoto={handleGetPhoto} />

            <div className="min-w-0 flex-grow">
              <h1 className="text-2xl font-bold uppercase leading-tight tracking-tight sm:text-3xl">
                {person.nombres} {person.paterno} {person.materno}
              </h1>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-foreground/20 bg-foreground/5 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-foreground">
                  {person.dni}
                </span>
                {age !== null && <Chip>{age} años</Chip>}
                {person.sexo && <Chip>{person.sexo.toUpperCase().startsWith("M") ? "Masculino" : "Femenino"}</Chip>}
                {person.estado_civil && <Chip>{String(person.estado_civil).toLowerCase()}</Chip>}
              </div>

              <p className="mt-2.5 text-xs text-default-400">{ubigeoLine}</p>
            </div>

            <div
              className="flex flex-row flex-wrap gap-2 border-t border-divider pt-4 sm:w-40 sm:flex-shrink-0 sm:flex-col sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0"
              data-export-ignore
            >
              <Button className="flex-1 sm:w-full" size="sm" variant="bordered" onPress={handleCopyDni}>
                Copiar DNI
              </Button>
              <SharePersonButton dni={person.dni} nombre={`${person.nombres} ${person.paterno}`} />
              <ShareImageButton
                nombreArchivo={`${person.dni}-${person.nombres}-${person.paterno}`}
                objetivo={fichaRef}
              />
              <Button
                className={favorite ? "flex-1 border-foreground sm:w-full" : "flex-1 sm:w-full"}
                size="sm"
                variant="bordered"
                onPress={() => toggleFavorite(person.dni)}
              >
                {favorite ? "Guardado" : "Guardar"}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-4 border-t border-divider p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
            <Field label="Nacimiento" value={formatFecha(person.fecha_nac)} />
            <Field label="Dirección" value={person.direccion} />
            <Field label="Ubigeo" value={ubigeoLine} />
            <Field label="Padre" value={person.padre} />
            <Field label="Madre" value={person.madre} />
            <Field label="Estado civil" value={person.estado_civil} />
          </div>
        </div>

        {/* ---------- Teléfonos y trabajos ---------- */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <PersonTelefonos
            error={telefonosError}
            loading={telefonosLoading}
            telefonos={telefonos}
            onRetry={cargarTelefonos}
          />
          <PersonTrabajos
            empleos={empleos}
            error={empleosError}
            loading={empleosLoading}
            nombres={nombresEmpresas}
            onRetry={cargarEmpleos}
          />
        </div>

        {/* Solo sale en la imagen exportada, nunca en pantalla: los telefonos y
            trabajos cambian, asi que una captura sin fecha es engañosa. */}
        <p
          hidden
          className="text-center text-[10px] text-default-400"
          data-export-only
        >
          Shanty Seeker · DNI {person.dni} · consultado el{" "}
          {new Date().toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" })}
        </p>
        </div>
      </div>
    </section>
  );
}
