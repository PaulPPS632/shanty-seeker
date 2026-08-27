"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

import { createClient } from "@/utils/supabase/client";

interface RecentView {
  dni: string;
  viewed_at: string;
}

interface RecentViewsContextValue {
  recentViews: RecentView[];
  registerView: (dni: string) => void;
}

const RecentViewsContext = createContext<RecentViewsContextValue | null>(null);

export function RecentViewsProvider({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  const [recentViews, setRecentViews] = useState<RecentView[]>([]);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    supabase
      .from("vistos_recientemente")
      .select("dni, viewed_at")
      .eq("user_id", userId)
      .order("viewed_at", { ascending: false })
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        setRecentViews(data);
      });

    return () => {
      active = false;
    };
  }, [userId]);

  const registerView = (dni: string) => {
    const supabase = createClient();
    const viewed_at = new Date().toISOString();

    setRecentViews((prev) => [{ dni, viewed_at }, ...prev.filter((v) => v.dni !== dni)]);

    supabase
      .from("vistos_recientemente")
      .upsert({ user_id: userId, dni, viewed_at }, { onConflict: "user_id,dni" })
      .then(() => {});
  };

  const value = useMemo<RecentViewsContextValue>(
    () => ({ recentViews, registerView }),
    [recentViews],
  );

  return (
    <RecentViewsContext.Provider value={value}>
      {children}
    </RecentViewsContext.Provider>
  );
}

export function useRecentViews() {
  const ctx = useContext(RecentViewsContext);
  if (!ctx) throw new Error("useRecentViews must be used within RecentViewsProvider");
  return ctx;
}
