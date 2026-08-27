export const formatFecha = (fecha?: string | null) => {
  if (!fecha) return "";
  const date = new Date(fecha);
  if (isNaN(date.getTime())) return fecha;
  return date.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
};

export const computeAge = (fecha?: string | null): number | null => {
  if (!fecha) return null;
  const date = new Date(fecha);
  if (isNaN(date.getTime())) return null;
  const diff = Date.now() - date.getTime();
  const age = Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
  return age >= 0 && age < 130 ? age : null;
};

export const ubigeoParts = (ubigeo?: string) =>
  (ubigeo || "")
    .split("·")
    .map((s) => s.trim())
    .filter(Boolean);

export const initialsOf = (nombres: string, paterno: string) => {
  const words = (nombres || "").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return (words[0][0] + (paterno?.[0] || "")).toUpperCase();
  return "??";
};
