import { describe, it, expect } from "vitest";
import { harTilgang } from "./roller";

describe("harTilgang", () => {
  it.each([
    ["eier", "les", true],
    ["eier", "skriv", true],
    ["eier", "eier", true],
    ["redigerer", "les", true],
    ["redigerer", "skriv", true],
    ["redigerer", "eier", false],
    ["leser", "les", true],
    ["leser", "skriv", false],
    ["leser", "eier", false],
  ] as const)("%s → %s: %s", (rolle, nivaa, forventet) => {
    expect(harTilgang(rolle, nivaa)).toBe(forventet);
  });
  it("ingen rolle gir ingen tilgang", () => {
    expect(harTilgang(null, "les")).toBe(false);
    expect(harTilgang(undefined, "les")).toBe(false);
  });
});
