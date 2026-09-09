"use client";

import type { ReactNode } from "react";
import { useState } from "react";

import { CreditsProvider } from "@/utils/credits-context";
import { FavoritesProvider } from "@/utils/favorites-context";
import { RecentViewsProvider } from "@/utils/recent-views-context";
import PanelSidebar from "@/components/panel-sidebar";
import { MenuIcon } from "@/components/icons";

export default function PanelShell({
  email,
  userId,
  esAdmin,
  children,
}: {
  email: string;
  userId: string;
  esAdmin: boolean;
  children: ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <CreditsProvider userId={userId}>
      <FavoritesProvider userId={userId}>
        <RecentViewsProvider userId={userId}>
        <div className="fixed inset-0 flex bg-background">
          <PanelSidebar
            email={email}
            esAdmin={esAdmin}
            open={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-3 border-b border-divider px-4 py-3 md:hidden">
              <button
                aria-label="Abrir menú"
                className="flex h-9 w-9 items-center justify-center rounded-md border border-divider text-foreground"
                onClick={() => setSidebarOpen(true)}
              >
                <MenuIcon size={18} />
              </button>
              <span className="text-sm font-bold">Shanty Seeker</span>
            </div>
            <main className="flex-1 overflow-y-auto">{children}</main>
          </div>
        </div>
        </RecentViewsProvider>
      </FavoritesProvider>
    </CreditsProvider>
  );
}
