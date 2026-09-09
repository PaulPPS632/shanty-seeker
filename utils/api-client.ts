"use client";

import { addToast } from "@heroui/toast";

import { refrescarCreditos, sugerirSaldo } from "@/utils/credits-bus";
import { ENVIRONMENT } from "@/environment/environment";
import { createClient } from "@/utils/supabase/client";

// Una sola redireccion aunque varias llamadas fallen a la vez: el bucle de RUCs de
// la ficha de persona puede disparar N peticiones seguidas.
let reautenticando = false;

function forzarReautenticacion() {
  if (reautenticando) return;
  reautenticando = true;

  addToast({
    title: "Tu sesión expiró",
    description: "Vuelve a iniciar sesión para continuar.",
    color: "danger",
  });

  const destino = `${window.location.pathname}${window.location.search}`;

  window.location.href = `/?next=${encodeURIComponent(destino)}`;
}

/**
 * fetch contra el backend Express con el JWT de Supabase adjunto.
 *
 * - `path` es siempre relativo al backend: "/api/ruc/20498542264".
 * - Devuelve el `Response` crudo a proposito: los call sites leen `.json()`,
 *   `res.ok`, `res.status` y cabeceras propias como `X-Origen`.
 * - Preserva method, body, signal y las cabeceras que pase el llamador.
 */
export async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const supabase = createClient();
  // getSession() lee la cookie (sin red) y solo renueva si al access token le
  // quedan menos de 90 s. Las renovaciones concurrentes se deduplican dentro de
  // auth-js, asi que llamarlo en bucle no multiplica las peticiones.
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);

  if (data.session) {
    headers.set("Authorization", `Bearer ${data.session.access_token}`);
  }

  const url = `${ENVIRONMENT.BACK}${path}`;
  const res = await fetch(url, { ...init, headers });

  anotarSaldo(res);

  if (res.status === 402) {
    await avisarSinCreditos(res);

    return res;
  }

  if (res.status !== 401) return res;

  // 401: el token pudo caducar entre la lectura y la llegada al backend (desfase
  // de reloj, pestana dormida). Un unico reintento con refresh forzado.
  // `init.body` es siempre string en esta app, se puede reenviar.
  const { data: renovada, error } = await supabase.auth.refreshSession();

  if (error || !renovada.session) {
    // El refresh token tampoco sirve: la sesion esta muerta de verdad.
    forzarReautenticacion();

    return res;
  }

  headers.set("Authorization", `Bearer ${renovada.session.access_token}`);

  const reintento = await fetch(url, { ...init, headers });

  anotarSaldo(reintento);

  if (reintento.status === 402) {
    await avisarSinCreditos(reintento);

    return reintento;
  }

  if (reintento.status === 401) {
    // Token recien emitido y el backend lo sigue rechazando: es un problema del
    // backend (JWKS/config), no de la sesion. No se cierra sesion; se devuelve el
    // 401 para que el call site muestre su error habitual.
    addToast({
      title: "No autorizado",
      description: "El servidor rechazó la sesión.",
      color: "danger",
    });
  }

  return reintento;
}

/**
 * Lee X-Creditos-Saldo y se lo pasa al contexto para que el numero del sidebar
 * se mueva al instante. Solo llega si el backend la expone en `exposedHeaders`;
 * si no, no pasa nada y realtime hace el trabajo un momento despues.
 */
function anotarSaldo(res: Response): void {
  const h = res.headers.get("X-Creditos-Saldo");

  if (h === null) return;

  const n = Number(h);

  if (Number.isFinite(n)) sugerirSaldo(n);
}

/**
 * 402: quedarse sin creditos NO es quedarse sin sesion, asi que aqui no se
 * redirige ni se cierra sesion (a diferencia del 401). Se avisa y se devuelve
 * la respuesta para que el call site muestre su error habitual.
 */
async function avisarSinCreditos(res: Response): Promise<void> {
  let detalle = "Recarga creditos para seguir consultando.";

  try {
    const cuerpo = (await res.clone().json()) as { detalle?: string };

    if (cuerpo?.detalle) detalle = cuerpo.detalle;
  } catch {
    /* cuerpo no-JSON: se deja el mensaje por defecto */
  }

  addToast({ title: "Sin creditos", description: detalle, color: "warning" });
  // El 402 no cambia la fila, asi que realtime no dispara: hay que releer.
  refrescarCreditos();
}
