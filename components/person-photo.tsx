"use client";

import { Image } from "@heroui/image";
import { Button } from "@heroui/button";
import { Modal, ModalContent, ModalBody, useDisclosure } from "@heroui/modal";
import clsx from "clsx";

import { Person } from "@/types";
import { initialsOf } from "@/utils/person";

const SIZES = {
  sm: { outer: "w-28", dim: "w-28", placeholderDim: "h-28", text: "text-xl", width: 112, height: 150 },
  lg: { outer: "w-36", dim: "w-36", placeholderDim: "h-36", text: "text-2xl", width: 144, height: 192 },
} as const;

export interface PersonPhotoProps {
  person: Person;
  size?: keyof typeof SIZES;
  loading?: boolean;
  onRequestPhoto?: () => void;
  className?: string;
}

export function PersonPhoto({ person, size = "sm", loading, onRequestPhoto, className }: PersonPhotoProps) {
  const { outer, dim, placeholderDim, text, width, height } = SIZES[size];
  const { isOpen, onOpen, onOpenChange } = useDisclosure();
  const photoSrc = person.foto ? `data:image/jpeg;base64,${person.foto}` : null;

  return (
    <div className={clsx("flex flex-shrink-0 flex-col items-center gap-2", outer, className)}>
      {photoSrc ? (
        <>
          <button
            type="button"
            aria-label="Ver foto en pantalla completa"
            onClick={onOpen}
            className={clsx(dim, "group relative aspect-[3/4] cursor-zoom-in overflow-hidden rounded-md")}
          >
            <Image
              alt="Foto"
              className={clsx(dim, "aspect-[3/4] rounded-md object-cover transition-transform group-hover:scale-105")}
              src={photoSrc}
              width={width}
              height={height}
            />
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-md bg-black/0 opacity-0 transition-all group-hover:bg-black/40 group-hover:opacity-100">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
                <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />
              </svg>
            </span>
          </button>

          <Modal isOpen={isOpen} onOpenChange={onOpenChange} size="3xl" backdrop="blur">
            <ModalContent>
              {() => (
                <ModalBody className="items-center p-2">
                  <div className="relative">
                    <img alt="Foto" src={photoSrc} className="h-[80vh] max-h-[80vh] w-auto rounded-md object-contain" />
                    <Button
                      as="a"
                      href={photoSrc}
                      download={`foto-${person.dni}.jpg`}
                      size="sm"
                      isIconOnly
                      className="absolute right-3 top-3 bg-black/50 text-white"
                      aria-label="Descargar foto"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                        <path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" />
                      </svg>
                    </Button>
                  </div>
                </ModalBody>
              )}
            </ModalContent>
          </Modal>
        </>
      ) : (
        <>
          <div className={clsx("flex aspect-[3/4] items-center justify-center rounded-md bg-default-200 font-bold text-black", placeholderDim, text)}>
            {initialsOf(person.nombres, person.paterno)}
          </div>
          {onRequestPhoto && (
            <Button size="sm" variant="bordered" className="w-full text-xs" isLoading={loading} onPress={onRequestPhoto}>
              Obtener foto
            </Button>
          )}
        </>
      )}
    </div>
  );
}
