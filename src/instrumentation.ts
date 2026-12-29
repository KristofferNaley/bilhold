/**
 * Planlagt jobb i containeren: genererer oppføringer fra gjentakende poster ved oppstart og så hver time,
 * og sender månedens km-varsel.
 * Jobben er idempotent (unik indeks), så omstart og overlapp gir ikke dobbeltposter.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.BILHOLD_UTEN_JOBB === "1") return;
  const { genererGjentakende } = await import("./lib/gjentakende-jobb");
  const kjor = async () => {
    try {
      const { ryddSlettedeBiler } = await import("./lib/rydd");
      const slettet = await ryddSlettedeBiler();
      if (slettet > 0) console.log(`Fjernet ${slettet} bil(er) som var slettet i over 30 dager`);
      await (await import("./lib/logg")).ryddLogg();
      const r = await genererGjentakende();
      if (r.opprettet > 0) console.log(`Gjentakende poster: ${r.opprettet} nye oppføringer (${r.poster} poster)`);
    } catch (e) {
      console.error("Gjentakende poster: feil", e);
    }
    try {
      const sendt = await (await import("./lib/km-varsel")).sendKmVarsler();
      if (sendt > 0) console.log(`Km-varsel sendt til ${sendt} bruker(e)`);
    } catch (e) {
      console.error("Km-varsel: feil", (e as Error).message);
    }
  };
  setTimeout(kjor, 10_000); // la migrasjonene bli ferdige først
  setInterval(kjor, 60 * 60 * 1000).unref();
}
