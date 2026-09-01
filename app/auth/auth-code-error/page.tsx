import NextLink from "next/link";

import { sanitizeNext } from "@/utils/safe-redirect";

export default async function AuthCodeErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = sanitizeNext((await searchParams).next);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 text-center">
      <h1 className="text-2xl font-semibold">No se pudo iniciar sesión</h1>
      <p className="text-default-500">
        El enlace expiró o ya fue usado. Intenta de nuevo.
      </p>
      <NextLink
        className="mt-2 text-sm text-primary hover:underline"
        href={`/?next=${encodeURIComponent(next)}`}
      >
        Intentar de nuevo
      </NextLink>
    </div>
  );
}
