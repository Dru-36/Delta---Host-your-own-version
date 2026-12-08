export function Placeholder({ title, note }: { title: string; note: string }) {
  return (
    <section className="rounded-2xl border border-dashed border-line p-5 text-muted">
      <h2 className="mb-1 font-semibold text-fg">{title}</h2>
      <p className="text-sm">{note}</p>
    </section>
  )
}
