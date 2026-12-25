import { afterEach, describe, expect, it, vi } from "vitest";
import { dekrypter, krypter } from "./hemmelighet";

const A = "a".repeat(40);

describe("krypter/dekrypter", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("gir tilbake verdien, og lagrer den ikke i klartekst", () => {
    vi.stubEnv("APP_SECRET", A);
    const k = krypter("hemmelig-nokkel");
    expect(k).not.toContain("hemmelig");
    expect(k).not.toBe(krypter("hemmelig-nokkel"));
    expect(dekrypter(k)).toBe("hemmelig-nokkel");
  });
  it("gir null med feil APP_SECRET eller endret innhold", () => {
    vi.stubEnv("APP_SECRET", A);
    const k = krypter("hemmelig-nokkel");
    expect(dekrypter(k.slice(0, -2) + (k.endsWith("AA") ? "BB" : "AA"))).toBeNull();
    vi.stubEnv("APP_SECRET", "b".repeat(40));
    expect(dekrypter(k)).toBeNull();
  });
  it("faller tilbake til SESSION_SECRET for eldre installasjoner", () => {
    vi.stubEnv("APP_SECRET", "");
    vi.stubEnv("SESSION_SECRET", A);
    const k = krypter("x");
    vi.stubEnv("APP_SECRET", A);
    expect(dekrypter(k)).toBe("x");
  });
});
