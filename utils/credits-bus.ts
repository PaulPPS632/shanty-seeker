"use client";

/**
 * Puente entre apiFetch (que no es un componente y no puede usar hooks) y
 * CreditsProvider. Evita el import circular api-client -> contexto -> api-client.
 */

type Escucha = { sugerir: (saldo: number) => void; refrescar: () => void };

const subs = new Set<Escucha>();

export function suscribirCreditos(e: Escucha): () => void {
  subs.add(e);

  return () => {
    subs.delete(e);
  };
}

/**
 * Saldo que vino en la cabecera X-Creditos-Saldo. Es una PISTA optimista: el
 * backend la emite tras reservar el peor caso y antes de liquidar, asi que
 * puede leer mas bajo de lo real. Realtime la corrige en cuanto Supabase
 * confirma. Sirve para que el numero se mueva al instante.
 */
export function sugerirSaldo(saldo: number): void {
  subs.forEach((e) => e.sugerir(saldo));
}

/** Fuerza releer el saldo de Supabase. Se llama tras un 402. */
export function refrescarCreditos(): void {
  subs.forEach((e) => e.refrescar());
}
