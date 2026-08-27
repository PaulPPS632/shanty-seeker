export default function AuthCodeErrorPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 text-center">
      <h1 className="text-2xl font-semibold">No se pudo iniciar sesión</h1>
      <p className="text-default-500">
        El enlace expiró o ya fue usado. Intenta de nuevo.
      </p>
    </div>
  );
}
