"use client";

import { useEffect, useState } from "react";
import NextLink from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@heroui/button";
import { Spinner } from "@heroui/spinner";
import { addToast } from "@heroui/toast";
import posthog from "posthog-js";

import { Person } from "@/types";
import { ArrowLeftIcon } from "@/components/icons";
import { Field, Chip } from "@/components/person-field";
import { PersonPhoto } from "@/components/person-photo";
import { SharePersonButton } from "@/components/share-person-button";
import { useFavorites } from "@/utils/favorites-context";
import { useRecentViews } from "@/utils/recent-views-context";
import { ENVIRONMENT } from "@/environment/environment";
import { formatFecha, computeAge, ubigeoParts } from "@/utils/person";

export default function PersonaDetallePage() {
  const params = useParams<{ id: string }>();
  const dni = decodeURIComponent(params.id);

  const [person, setPerson] = useState<Person | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [photoLoading, setPhotoLoading] = useState(false);

  const { isFavorite, toggleFavorite } = useFavorites();
  const { registerView } = useRecentViews();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    fetch(`${ENVIRONMENT.BACK}/api/padron/search?dni=${dni}`)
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

  const handleGetPhoto = async () => {
    if (!person) return;
    setPhotoLoading(true);
    posthog.capture("person_photo_requested");
    try {
      const response = await fetch(`${ENVIRONMENT.BACK}/api/padron/photo-cached/${person.dni}`);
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
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <NextLink href="/panel/personas" className="flex w-fit items-center gap-1.5 text-sm text-default-400 transition-colors hover:text-foreground">
          <ArrowLeftIcon size={12} />
          Volver a Personas
        </NextLink>

        <div className="rounded-lg border border-divider p-6">
          <div className="flex flex-col gap-6 md:flex-row">
            <PersonPhoto person={person} size="lg" loading={photoLoading} onRequestPhoto={handleGetPhoto} />

            <div className="flex-grow">
              <h1 className="mb-1 text-2xl font-bold uppercase tracking-tight">
                {person.nombres} {person.paterno} {person.materno}
              </h1>

              <div className="mb-5 flex flex-wrap gap-2">
                {age !== null && <Chip>{age} años</Chip>}
                {person.sexo && <Chip>{person.sexo.toUpperCase().startsWith("M") ? "Masculino" : "Femenino"}</Chip>}
              </div>

              <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                <Field label="DNI" value={person.dni} />
                <Field label="Nacimiento" value={formatFecha(person.fecha_nac)} />
                <Field label="Ubigeo" value={ubigeoLine} />
                <Field label="Dirección" value={person.direccion} />
                <Field label="Estado civil" value={person.estado_civil} />
                <Field label="Padres" value={[person.padre, person.madre].filter(Boolean).join(" / ")} />
              </div>
            </div>

            <div className="flex flex-col gap-2 border-t border-divider pt-4 md:w-40 md:flex-shrink-0 md:border-l md:border-t-0 md:pl-4 md:pt-0">
              <Button size="sm" variant="bordered" className="w-full" onPress={handleCopyDni}>
                Copiar DNI
              </Button>
              <SharePersonButton dni={person.dni} nombre={`${person.nombres} ${person.paterno}`} />
              <Button
                size="sm"
                variant="bordered"
                className={favorite ? "w-full border-foreground" : "w-full"}
                onPress={() => toggleFavorite(person.dni)}
              >
                {favorite ? "Guardado" : "Guardar"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
