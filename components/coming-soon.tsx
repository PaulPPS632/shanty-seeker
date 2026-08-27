export default function ComingSoon({ title }: { title: string }) {
  return (
    <section className="flex min-h-screen flex-col items-center justify-center gap-2 text-center">
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="text-default-500">Próximamente</p>
    </section>
  );
}
