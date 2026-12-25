import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { gjenkjennFiltype } from "./filtype";
import { normaliserBilde } from "./bilde";

const FIL = process.env.HEIC_TESTFIL;

describe("normaliserBilde", () => {
  it("lar JPEG være uendret", async () => {
    const buf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const r = await normaliserBilde("a.jpg", buf, gjenkjennFiltype(buf)!);
    expect(r.buf).toBe(buf);
    expect(r.navn).toBe("a.jpg");
  });
  it.skipIf(!FIL || !existsSync(FIL ?? ""))("gjør HEIC om til JPEG og endrer filnavnet", async () => {
    const buf = readFileSync(FIL!);
    const ft = gjenkjennFiltype(buf)!;
    expect(ft.mime).toBe("image/heic");
    const r = await normaliserBilde("IMG_1.HEIC", buf, ft);
    expect(r.ft.mime).toBe("image/jpeg");
    expect(r.navn).toBe("IMG_1.jpg");
    expect(gjenkjennFiltype(r.buf)?.mime).toBe("image/jpeg");
  }, 60_000);
});
