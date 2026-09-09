"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { suscribirCreditos } from "@/utils/credits-bus";
import { createClient } from "@/utils/supabase/client";

interface CreditsContextValue {
  /** null mientras carga, o si el usuario todavia no tiene cuenta de creditos. */
  saldo: number | null;
  cargando: boolean;
  /** Relee el saldo desde Supabase. Se llama tras un 402. */
  refrescar: () => void;
}

const CreditsContext = createContext<CreditsContextValue | null>(null);

/**
 * A diferencia de FavoritesProvider, este contexto es de SOLO LECTURA: el
 * cliente no puede escribir el saldo (no hay policy de UPDATE en
 * creditos_saldo, y la publishable key va en el bundle). Solo lo escribe el
 * backend a traves de los RPC.
 */
export function CreditsProvider({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  const [saldo, setSaldo] = useState<number | null>(null);
  const [cargando, setCargando] = useState(true);
  const [version, setVersion] = useState(0);

  const refrescar = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    supabase
      .from("creditos_saldo")
      .select("saldo")
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        setCargando(false);
        // Sin fila todavia (la crea el trigger de alta o la primera consulta):
        // se deja en null y el sidebar no muestra un 0 enganoso.
        if (error || !data) return;
        setSaldo(data.saldo as number);
      });

    return () => {
      active = false;
    };
  }, [userId, version]);

  // Realtime: el saldo baja solo mientras el bucle de RUCs de la ficha de
  // persona consume, y sube en cuanto el admin recarga. La cabecera
  // X-Creditos-Saldo no sirve para esto: se emite antes de que vuelva la
  // liquidacion, asi que lleva el peor caso. La fuente de verdad es la tabla.
  useEffect(() => {
    const supabase = createClient();
    const canal = supabase
      .channel(`creditos:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "creditos_saldo",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const fila = payload.new as { saldo?: number } | null;

          if (fila && typeof fila.saldo === "number") setSaldo(fila.saldo);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(canal);
    };
  }, [userId]);

  // apiFetch avisa por aqui: sugiere el saldo de la cabecera (instantaneo) y
  // pide releer tras un 402, que es justo el caso en que realtime NO dispara
  // porque la fila no cambio.
  useEffect(
    () =>
      suscribirCreditos({
        sugerir: (n) => setSaldo(n),
        refrescar,
      }),
    [refrescar],
  );

  const value = useMemo(
    () => ({ saldo, cargando, refrescar }),
    [saldo, cargando, refrescar],
  );

  return <CreditsContext.Provider value={value}>{children}</CreditsContext.Provider>;
}

export function useCredits() {
  const ctx = useContext(CreditsContext);

  if (!ctx) throw new Error("useCredits debe usarse dentro de CreditsProvider");

  return ctx;
}
