import NextLink from "next/link";
import { Button } from "@heroui/button";

import { ArrowLeftIcon } from "@/components/icons";

export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 text-center">
      <p className="text-sm font-semibold tracking-widest text-default-500">404</p>
      <h1 className="text-2xl font-bold text-foreground">Página no encontrada</h1>
      <p className="max-w-sm text-sm text-default-400">
        La página que buscas no existe o fue movida.
      </p>
      <Button as={NextLink} href="/" size="sm" variant="bordered" className="mt-2">
        <ArrowLeftIcon size={12} />
        Volver al inicio
      </Button>
    </div>
  );
}
