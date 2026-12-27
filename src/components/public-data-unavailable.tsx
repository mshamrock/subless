export function PublicDataUnavailable({ title }: { title: string }) {
  return (
    <section className="space-y-4">
      <h1 className="text-4xl font-bold tracking-tight">{title}</h1>
      <p className="text-[var(--color-muted)]" role="status">
        Community data is temporarily unavailable. Please try again later.
      </p>
    </section>
  );
}
