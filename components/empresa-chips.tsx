import clsx from "clsx";

// ACTIVO/HABIDO son lo esperado; el resto (baja, no habido) merece destacarse
// porque es justo lo que se mira al verificar una empresa.
const ESTADO_OK = "ACTIVO";
const CONDICION_OK = "HABIDO";

export function EstadoChip({ estado }: { estado?: string | null }) {
  if (!estado) return null;
  const ok = estado.toUpperCase() === ESTADO_OK;

  return (
    <span
      className={clsx(
        "rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase",
        ok ? "border-success/30 bg-success/10 text-success" : "border-warning/40 bg-warning/10 text-warning-600",
      )}
    >
      {estado}
    </span>
  );
}

export function CondicionChip({ condicion }: { condicion?: string | null }) {
  if (!condicion) return null;
  const ok = condicion.toUpperCase() === CONDICION_OK;

  return (
    <span
      className={clsx(
        "rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase",
        ok ? "border-success/30 bg-success/10 text-success" : "border-danger/30 bg-danger/10 text-danger",
      )}
    >
      {condicion}
    </span>
  );
}
