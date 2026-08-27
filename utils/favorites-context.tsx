"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

import { createClient } from "@/utils/supabase/client";

interface FavoritesContextValue {
  favorites: Set<string>;
  isFavorite: (dni: string) => boolean;
  toggleFavorite: (dni: string) => void;
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

export function FavoritesProvider({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    supabase
      .from("favoritos")
      .select("dni")
      .eq("user_id", userId)
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        setFavorites(new Set(data.map((row) => row.dni)));
      });

    return () => {
      active = false;
    };
  }, [userId]);

  const toggleFavorite = (dni: string) => {
    const supabase = createClient();
    const wasFavorite = favorites.has(dni);

    setFavorites((prev) => {
      const next = new Set(prev);
      if (wasFavorite) next.delete(dni);
      else next.add(dni);
      return next;
    });

    const query = wasFavorite
      ? supabase.from("favoritos").delete().eq("user_id", userId).eq("dni", dni)
      : supabase.from("favoritos").insert({ user_id: userId, dni });

    query.then(({ error }) => {
      if (!error) return;
      setFavorites((prev) => {
        const next = new Set(prev);
        if (wasFavorite) next.add(dni);
        else next.delete(dni);
        return next;
      });
    });
  };

  const value = useMemo<FavoritesContextValue>(
    () => ({
      favorites,
      isFavorite: (dni: string) => favorites.has(dni),
      toggleFavorite,
    }),
    [favorites],
  );

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error("useFavorites must be used within FavoritesProvider");
  return ctx;
}
