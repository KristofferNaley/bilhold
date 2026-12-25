import type { hentHendelser } from "@/lib/logg";
import { tid } from "@/lib/tid";

const TYPE = { innlogging: "Innlogging", mcp: "MCP", svv: "Vegvesen", system: "System" } as const;

export function Hendelser({ rader }: { rader: Awaited<ReturnType<typeof hentHendelser>> }) {
  if (rader.length === 0) return <p className="text-sm muted">Ingenting er loggført ennå.</p>;
  return (
    <ul className="divide-y divide-kant text-sm">
      {rader.map((h) => (
        <li key={h.id} className="flex flex-wrap items-baseline gap-x-3 py-2">
          <span className="w-32 shrink-0 text-xs muted tabular-nums">{tid(h.tid)}</span>
          <span className="w-20 shrink-0 text-xs font-semibold">{TYPE[h.type]}</span>
          <span className={`min-w-0 basis-full break-words sm:flex-1 sm:basis-0 ${h.ok ? "" : "text-feil"}`}>
            {h.ok ? "" : "✕ "}
            {h.type === "mcp" ? `Verktøyet ${h.detalj}` : h.type === "svv" ? (h.ok ? "Oppslag besvart" : `Oppslag feilet (${h.detalj})`) : h.detalj}
            {h.bruker && <span className="muted"> · {h.bruker}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
