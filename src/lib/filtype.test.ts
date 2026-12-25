import { describe, it, expect } from "vitest";
import { gjenkjennFiltype } from "./filtype";

const pad = (b: number[] | string) => {
  const arr = typeof b === "string" ? [...b].map((c) => c.charCodeAt(0)) : b;
  return new Uint8Array([...arr, ...new Array(16).fill(0)]);
};

describe("gjenkjennFiltype", () => {
  it("JPEG, PNG, WebP, HEIC, PDF", () => {
    expect(gjenkjennFiltype(pad([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe("image/jpeg");
    expect(gjenkjennFiltype(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.mime).toBe("image/png");
    expect(gjenkjennFiltype(pad("RIFF\0\0\0\0WEBPVP8 "))?.mime).toBe("image/webp");
    expect(gjenkjennFiltype(pad("\0\0\0\x18ftypheic"))?.mime).toBe("image/heic");
    expect(gjenkjennFiltype(pad("%PDF-1.7\n"))).toEqual({ mime: "application/pdf", ext: "pdf", type: "pdf" });
  });
  it("avviser alt annet, også HTML forkledd som bilde", () => {
    expect(gjenkjennFiltype(pad("<html><script>"))).toBeNull();
    expect(gjenkjennFiltype(pad("GIF89a"))).toBeNull();
    expect(gjenkjennFiltype(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });
});
