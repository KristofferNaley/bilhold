import { describe, it, expect } from "vitest";
import { erTillattRedirect, pkceOk, redirectMatcher } from "./oauth-krypto";

describe("pkceOk", () => {
  // Eksempel fra RFC 7636, vedlegg B
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
  it("godtar riktig verifier", () => {
    expect(pkceOk(verifier, challenge)).toBe(true);
  });
  it("avviser feil eller for kort verifier", () => {
    expect(pkceOk(verifier.replace("d", "e"), challenge)).toBe(false);
    expect(pkceOk("kort", challenge)).toBe(false);
  });
});

describe("erTillattRedirect", () => {
  it("godtar claude.ai og claude.com over https", () => {
    expect(erTillattRedirect("https://claude.ai/api/mcp/auth_callback", "")).toBe(true);
    expect(erTillattRedirect("https://claude.com/api/mcp/auth_callback", "")).toBe(true);
  });
  it("godtar loopback for lokale klienter", () => {
    expect(erTillattRedirect("http://localhost:33418/callback", "")).toBe(true);
    expect(erTillattRedirect("http://127.0.0.1:5000/cb", "")).toBe(true);
  });
  it("avviser andre verter, http og lure varianter", () => {
    expect(erTillattRedirect("https://evil.example/cb", "")).toBe(false);
    expect(erTillattRedirect("http://claude.ai/cb", "")).toBe(false);
    expect(erTillattRedirect("https://claude.ai.evil.example/cb", "")).toBe(false);
    expect(erTillattRedirect("https://user@claude.ai/cb", "")).toBe(false);
    expect(erTillattRedirect("javascript:alert(1)", "")).toBe(false);
    expect(erTillattRedirect("ikke en url", "")).toBe(false);
  });
  it("tar med ekstra verter fra konfig", () => {
    expect(erTillattRedirect("https://min.klient.no/cb", "klient.no")).toBe(true);
  });
});

describe("redirectMatcher", () => {
  it("krever eksakt treff for https", () => {
    expect(redirectMatcher(["https://claude.ai/api/mcp/auth_callback"], "https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectMatcher(["https://claude.ai/api/mcp/auth_callback"], "https://claude.ai/annet")).toBe(false);
  });
  it("tillater annen port på loopback", () => {
    expect(redirectMatcher(["http://localhost:1234/callback"], "http://localhost:9999/callback")).toBe(true);
    expect(redirectMatcher(["http://localhost:1234/callback"], "http://localhost:9999/annet")).toBe(false);
  });
});
