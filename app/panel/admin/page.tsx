import { redirect } from "next/navigation";
import { cookies } from "next/headers";

import { createClient } from "@/utils/supabase/server";
import AdminPanel from "@/components/admin-panel";

export default async function AdminPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/");

  // Guardia en el servidor. No es la unica: cada RPC del panel comprueba
  // es_admin(auth.uid()) en Postgres, asi que aunque alguien llegue a la
  // pagina por su cuenta, no puede hacer nada.
  const { data: perfil } = await supabase
    .from("usuario_roles")
    .select("rol")
    .eq("user_id", user.id)
    .maybeSingle();

  if (perfil?.rol !== "ADMIN") redirect("/panel/personas");

  return <AdminPanel miId={user.id} />;
}
