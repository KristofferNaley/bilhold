import { beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { SignJWT } from "jose";
import { proxy } from "../proxy";
import { SESSION_COOKIE, lagSessionToken, lesSession } from "./session";

const HEMMELIG = "bare-for-tester-bare-for-tester-bare-for-tester";
beforeAll(() => void (process.env.APP_SECRET = HEMMELIG));
const token = (dagerSiden: number, varighet = 90) => {
  const iat = Math.floor(Date.now() / 1000) - dagerSiden * 86_400;
  return new SignJWT({ v: 3 }).setProtectedHeader({ alg: "HS256" }).setSubject("7").setIssuedAt(iat).setExpirationTime(iat + varighet * 86_400).sign(new TextEncoder().encode(HEMMELIG));
};
const kall = async (t: string, sti = "/", method = "GET") =>
  proxy(new NextRequest(`https://bil.eksempel.no${sti}`, { method, headers: { cookie: `${SESSION_COOKIE}=${t}`, "x-forwarded-proto": "https" } }));

describe("fornying av innlogging", () => {
  it("fornyes ved sidevisning når den er over ett døgn, med samme bruker og versjon", async () => {
    const c = (await kall(await token(31))).cookies.get(SESSION_COOKIE)!;
    expect(await lesSession(c.value)).toMatchObject({ userId: 7, versjon: 3 });
    expect(c).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", maxAge: 90 * 86_400 });
  });
  it("fornyes ikke samme døgn, ved server actions (utlogging) eller i API-et", async () => {
    expect((await kall(await lagSessionToken(7, 3))).cookies.get(SESSION_COOKIE)).toBeUndefined();
    expect((await kall(await token(31), "/", "POST")).cookies.get(SESSION_COOKIE)).toBeUndefined();
    expect((await kall(await token(31), "/api/filer/1")).cookies.get(SESSION_COOKIE)).toBeUndefined();
  });
  it("en utløpt innlogging sendes til /login og fornyes ikke", async () => {
    const r = await kall(await token(91), "/registrer?bil=1");
    expect(r.headers.get("location")).toContain("/login?neste=");
    expect(r.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });
});
