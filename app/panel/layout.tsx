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

  return (
    <PanelShell email={user.email ?? ""} userId={user.id}>
      {children}
    </PanelShell>
  );
}
