"use client";

import NextLink from "next/link";
import { Button } from "@heroui/button";
import clsx from "clsx";

import { Person } from "@/types";
import { Field, Chip } from "@/components/person-field";
import { PersonPhoto } from "@/components/person-photo";
import { SharePersonButton } from "@/components/share-person-button";
import { formatFecha, computeAge, ubigeoParts } from "@/utils/person";

export interface PersonCardProps {
  person: Person;
  selected: boolean;
  onToggleSelected: (dni: string) => void;
  favorite: boolean;
  onToggleFavorite: (dni: string) => void;
  photoLoading?: boolean;
  onGetPhoto: (dni: string) => void;
  onCopyDni: (dni: string) => void;
}

export function PersonCard({
  person,
  selected,
  onToggleSelected,
  favorite,
  onToggleFavorite,
  photoLoading,
  onGetPhoto,
  onCopyDni,
}: PersonCardProps) {
  const age = computeAge(person.fecha_nac);
  const [dep, prov, dist] = ubigeoParts(person.ubigeo_desc);
  const ubigeoLine = [dep, prov, dist].filter(Boolean).join(" · ") || person.ubigeo_desc || "—";

  return (
    <div className="rounded-lg border border-divider p-4 sm:p-5">
      <div className="flex flex-col gap-5 md:flex-row">
        <input
          type="checkbox"
          className="mt-1 h-3.5 w-3.5 flex-shrink-0 accent-foreground"
          checked={selected}
          onChange={() => onToggleSelected(person.dni)}
        />

        <PersonPhoto
          person={person}
          size="sm"
          loading={photoLoading}
          onRequestPhoto={() => onGetPhoto(person.dni)}
        />

        <div className="flex-grow">
          <h3 className="mb-3 text-lg font-bold uppercase tracking-tight">
            {person.nombres} {person.paterno} {person.materno}
          </h3>

          <div className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-3">
            <Field label="DNI" value={person.dni} />
            <Field label="Ubigeo" value={ubigeoLine} />
            <Field label="Nacimiento" value={formatFecha(person.fecha_nac)} />

            <Field label="Dirección" value={person.direccion} />
            <Field label="Estado civil" value={person.estado_civil} />
            <Field label="Padres" value={[person.padre, person.madre].filter(Boolean).join(" / ")} />
            <div className="flex flex-wrap gap-2">
              {age !== null && <Chip>{age} años</Chip>}
              {person.sexo && <Chip>{person.sexo.toUpperCase().startsWith("M") ? "Masculino" : "Femenino"}</Chip>}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-divider pt-4 md:w-[140px] md:flex-shrink-0 md:border-l md:border-t-0 md:pl-4 md:pt-0">
          <Button as={NextLink} href={`/panel/personas/${person.dni}`} size="sm" className="w-full bg-foreground text-background">
            Ver más
          </Button>
          <Button size="sm" variant="bordered" className="w-full" onPress={() => onCopyDni(person.dni)}>
            Copiar DNI
          </Button>
          <SharePersonButton dni={person.dni} nombre={`${person.nombres} ${person.paterno}`} />
          <Button
            size="sm"
            variant="bordered"
            className={clsx("w-full", favorite && "border-foreground")}
            onPress={() => onToggleFavorite(person.dni)}
          >
            {favorite ? "Guardado" : "Guardar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
