import { describe, it, expect, vi, afterEach } from "vitest";
import eksempel from "./__fixtures__/eksempel.json";
import { erGyldigRegnr, forsteKjoretoy, hentUttrekk, normaliserRegnr } from "./extract";
import { feilmelding, tolkSvar } from "./errors";
import { slaaOppRegnr } from "./client";
import type { KjoretoydataResponse } from "./types";

const nokkel = vi.hoisted(() => vi.fn<() => Promise<string | null>>());
vi.mock("./nokkel", () => ({ hentSvvNokkel: nokkel }));

const svar = eksempel as KjoretoydataResponse;

describe("regnr", () => {
  it("normaliseres", () => {
    expect(normaliserRegnr(" eb 123-45 ")).toBe("EB12345");
  });
  it("valideres 2–7 tegn", () => {
    expect(erGyldigRegnr("EB12345")).toBe(true);
    expect(erGyldigRegnr("ÆØÅ")).toBe(true);
    expect(erGyldigRegnr("A")).toBe(false);
    expect(erGyldigRegnr("ABCDEFGH")).toBe(false);
    expect(erGyldigRegnr("EB_123")).toBe(false);
  });
});

describe("hentUttrekk", () => {
  it("trekker ut feltene fra svaret", () => {
    const k = forsteKjoretoy(svar)!;
    expect(hentUttrekk(k)).toEqual({
      regnr: "EB12345",
      understellsnummer: "WVWZZZAUZKW000001",
      merke: "VOLKSWAGEN",
      modell: "GOLF",
      aarsmodell: 2019, // fra første registrering (forstegangsGodkjenning)
      drivstofftype: "Bensin / Elektrisk",
      euFrist: "2027-03-02",
      euSistGodkjent: "2025-02-20",
      foreslattKjopsdato: "2022-04-02", // 22:30 UTC = 00:30 norsk tid neste dag
      registreringsstatus: "Registrert",
      registreringsstatusKode: "REGISTRERT",
      avregistrertDato: null,
      erVraket: false,
    });
  });
  it("tåler nesten tomt svar", () => {
    expect(hentUttrekk({})).toMatchObject({ merke: null, modell: null, aarsmodell: null, euFrist: null });
  });
  it("bruker motor-drivstoff og Norge-dato som reserve", () => {
    const u = hentUttrekk({
      forstegangsregistrering: { registrertForstegangNorgeDato: "2001-05-05" },
      godkjenning: {
        tekniskGodkjenning: {
          tekniskeData: { motorOgDrivverk: { motor: [{ drivstoff: [{ drivstoffKode: { kodeNavn: "Diesel" } }] }] } },
        },
      },
    });
    expect(u.drivstofftype).toBe("Diesel");
    expect(u.aarsmodell).toBe(2001);
  });
});

describe("tolkSvar", () => {
  it.each([
    [204, null, "ukjent_regnr"],
    [400, null, "ugyldig_foresporsel"],
    [403, null, "ugyldig_nokkel"],
    [422, null, "kvote_brukt_opp"],
    [429, null, "kvote_brukt_opp"],
    [500, null, "ukjent_feil"],
    [200, { feilmelding: "OPPLYSNINGER_IKKE_TILGJENGELIGE" }, "ikke_tilgjengelig"],
    [200, { kjoretoydataListe: [] }, "ukjent_regnr"],
  ] as const)("HTTP %i → %s", (status, body, kode) => {
    expect(tolkSvar(status, body as KjoretoydataResponse | null, null)?.kode).toBe(kode);
  });
  it("OK-svar gir ingen feil", () => {
    expect(tolkSvar(200, svar, null)).toBeNull();
  });
  it("har norsk melding for alle feil", () => {
    expect(feilmelding({ kode: "kvote_brukt_opp" })).toMatch(/midnatt/);
    expect(feilmelding({ kode: "ukjent_feil", status: 502 })).toMatch(/HTTP 502/);
  });
});

describe("slaaOppRegnr", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sender nøkkelen i SVV-Authorization med Apikey-prefiks", async () => {
    nokkel.mockResolvedValue("hemmelig");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(svar), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const r = await slaaOppRegnr("eb 12345");
    expect(r.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.toString()).toBe(
      "https://akfell-datautlevering.atlas.vegvesen.no/enkeltoppslag/kjoretoydata?kjennemerke=EB12345",
    );
    expect((init.headers as Record<string, string>)["SVV-Authorization"]).toBe("Apikey hemmelig");
  });

  it("kaller ikke SVV uten nøkkel", async () => {
    nokkel.mockResolvedValue(null);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const r = await slaaOppRegnr("EB12345");
    expect(r).toEqual({ ok: false, feil: { kode: "mangler_nokkel" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("håndterer 204 uten body", async () => {
    nokkel.mockResolvedValue("k");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    const r = await slaaOppRegnr("AB12345");
    expect(r.ok === false && r.feil.kode).toBe("ukjent_regnr");
  });

  it("håndterer nettverksfeil", async () => {
    nokkel.mockResolvedValue("k");
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("ECONNRESET"))));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await slaaOppRegnr("AB12345");
    expect(r.ok === false && r.feil.kode).toBe("nettverk");
  });
});

import { naboRegnr } from "./extract";
describe("naboRegnr", () => {
  it("bytter om nabotall", () => {
    expect(naboRegnr("EL 12345")).toEqual(["EL21345", "EL13245", "EL12435", "EL12354"]);
  });
  it("hopper over like naboer og ugyldige", () => {
    expect(naboRegnr("AB11111")).toEqual([]);
    expect(naboRegnr("ÆØÅ")).toEqual([]);
  });
});

describe("vraket kjøretøy", () => {
  it("gjenkjennes fra registreringsstatus (format fra ekte svar)", () => {
    const u = hentUttrekk({
      registrering: {
        registreringsstatus: { kodeNavn: "Endelig avregistrert Vraket", kodeVerdi: "VRAKET", kodeBeskrivelse: "Vraket" },
        avregistrertSidenDato: "2024-05-02T10:00:00Z",
      },
    });
    expect(u).toMatchObject({ erVraket: true, registreringsstatusKode: "VRAKET", avregistrertDato: "2024-05-02" });
  });
});
