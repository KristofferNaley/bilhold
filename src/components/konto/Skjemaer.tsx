"use client";
import { Skjema, Send } from "@/components/Skjema";
import { endrePassord, lagreFristDager, lagreProfil } from "@/app/(app)/konto/actions";

export function ProfilSkjema({ navn, epost }: { navn: string; epost: string }) {
  return (
    <Skjema action={lagreProfil} className="grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className="label">Navn</span>
        <input name="navn" defaultValue={navn} required className="input" autoComplete="name" />
      </label>
      <label className="block">
        <span className="label">E-post (brukes ved innlogging)</span>
        <input name="epost" defaultValue={epost} required className="input" autoComplete="email" inputMode="email" autoCapitalize="none" />
      </label>
      <div className="sm:col-span-2">
        <Send className="btn">Lagre profil</Send>
      </div>
    </Skjema>
  );
}

export function PassordSkjema() {
  return (
    <Skjema action={endrePassord} className="grid gap-3 ">
      <label className="block">
        <span className="label">Nåværende passord</span>
        <input name="naa" type="password" required className="input" autoComplete="current-password" />
      </label>
      <label className="block">
        <span className="label">Nytt passord</span>
        <input name="nytt" type="password" required minLength={10} className="input" autoComplete="new-password" />
      </label>
      <label className="block">
        <span className="label">Gjenta nytt</span>
        <input name="gjenta" type="password" required minLength={10} className="input" autoComplete="new-password" />
      </label>
      <div className="">
        <Send className="btn">Bytt passord</Send>
        <span className="hint">Minst 10 tegn.</span>
      </div>
    </Skjema>
  );
}

export function FristSkjema({ dager }: { dager: number }) {
  return (
    <Skjema action={lagreFristDager} className="flex flex-wrap items-end gap-3">
      <label className="block">
        <span className="label">Varsle om frister innen (dager)</span>
        <input name="frist_dager" type="number" min={1} max={365} defaultValue={dager} required className="input w-32" />
      </label>
      <Send className="btn">Lagre</Send>
    </Skjema>
  );
}
