export function Overskrift({ tittel, children }: { tittel: string; children: React.ReactNode }) {
  return (
    <header>
      <h1 className="text-2xl font-semibold">{tittel}</h1>
      <p className="mt-1 text-sm muted">{children}</p>
    </header>
  );
}
