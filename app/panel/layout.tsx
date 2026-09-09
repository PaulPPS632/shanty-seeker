import type { ReactNode } from "react";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";

import { createClient } from "@/utils/supabase/server";
import PanelShell from "@/components/panel-shell";

export default async function PanelLayout({
  children,
}: {
  children: ReactNode;
}) {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/");

  // RLS deja leer la propia fila. Se resuelve aqui, en el servidor, para que el
  // enlace al panel de admin no parpadee al cargar.
  const { data: perfil } = await supabase
    .from("usuario_roles")
    .select("rol")
    .eq("user_id", user.id)
    .maybeSingle();

  return (
    <PanelShell
      email={user.email ?? ""}
      esAdmin={perfil?.rol === "ADMIN"}
      userId={user.id}
    >
      {children}
    </PanelShell>
  );
}
