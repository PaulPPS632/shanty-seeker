import { redirect } from "next/navigation";
import { cookies } from "next/headers";

import BeamsBackground from "@/components/beams-background";
import AuthForm from "@/components/auth-form";
import GoogleOneTap from "@/components/google-one-tap";
import { createClient } from "@/utils/supabase/server";
import { sanitizeNext } from "@/utils/safe-redirect";

const features = [
  "Busca por nombre y apellido por separado",
  "Busca por DNI",
  "Descarga de Cupones Ripley (cuando está en temporada)",
];

const upcoming = ["Entrega de números de teléfono", "Almacena tus últimas búsquedas"];

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = sanitizeNext((await searchParams).next);
  const isSharedLink = next !== "/panel";

  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) redirect(next);

  return (
    <div className="relative -mx-6 -mt-16 min-h-screen overflow-hidden">
      <GoogleOneTap next={next} />
      <div className="pointer-events-none absolute inset-0 -z-10">
        <BeamsBackground beamNumber={14} lightColor="#ffffff" rotation={30} speed={2.5} />
      </div>

      <div className="mx-auto grid min-h-screen max-w-7xl grid-cols-1 items-center gap-12 px-6 pt-16 lg:grid-cols-2">
        <div className="flex flex-col gap-6 text-white">
          {isSharedLink && (
            <div className="rounded-large border border-white/10 bg-black/30 p-4 backdrop-blur-sm">
              <p className="text-sm text-white/90">
                <span className="font-semibold">Te compartieron un perfil.</span>{" "}
                Inicia sesión o crea tu cuenta para verlo.
              </p>
            </div>
          )}

          <h1 className="text-5xl font-bold tracking-tight">Shanty Seeker</h1>

          <ul className="flex flex-col gap-2">
            {features.map((f) => (
              <li key={f} className="flex items-start gap-2 text-lg text-white/90">
                <span className="mt-1 text-primary">✓</span>
                <span>{f}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium uppercase tracking-wide text-white/50">
              Próximamente
            </span>
            <ul className="flex flex-col gap-2">
              {upcoming.map((f) => (
                <li key={f} className="flex items-start gap-2 text-white/70">
                  <span className="mt-1 text-white/40">•</span>
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 flex flex-col gap-3 rounded-large border border-white/10 bg-black/30 p-4 backdrop-blur-sm">
            <p className="text-sm text-white/80">
              Necesitas loguearte para obtener las nuevas funcionalidades y
              futuras experiencias que ofreceremos.
            </p>
            <p className="text-sm font-semibold text-warning">
              Este servicio es completamente libre, no abuses de él o
              tendremos que cerrarlo.
            </p>
          </div>
        </div>

        <div className="flex justify-center lg:justify-end">
          <AuthForm next={next} />
        </div>
      </div>
    </div>
  );
}
