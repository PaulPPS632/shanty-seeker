"use client";

import type { ReactNode } from "react";

import { FavoritesProvider } from "@/utils/favorites-context";
import { RecentViewsProvider } from "@/utils/recent-views-context";
import PanelSidebar from "@/components/panel-sidebar";

export default function PanelShell({
  email,
  userId,
  children,
}: {
  email: string;
  userId: string;
  children: ReactNode;
}) {
  return (
    <FavoritesProvider userId={userId}>
      <RecentViewsProvider userId={userId}>
        <div className="fixed inset-0 flex bg-background">
          <PanelSidebar email={email} />
          <main className="flex-1 overflow-y-auto">{children}</main>
        </div>
      </RecentViewsProvider>
    </FavoritesProvider>
  );
}
