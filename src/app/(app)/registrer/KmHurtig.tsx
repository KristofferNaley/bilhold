"use client";
import { useRouter } from "next/navigation";
import { Send, Skjema } from "@/components/Skjema";
import { lagreKmAvlesning } from "../biler/[id]/actions";

export function KmHurtig({ vehicleId, idag }: { vehicleId: number; idag: string }) {
  const router = useRouter();
  return (
    <Skjema action={lagreKmAvlesning} onSuksess={() => router.refresh()} >
      <div className="flex flex-col gap-3">
      <input type="hidden" name="vehicle_id" value={vehicleId} />
      <input
        name="km"
        inputMode="numeric"
        required
        autoComplete="off"
        aria-label="Km-stand"
        placeholder="Ny km-stand"
        className="input py-4 text-center font-mono text-3xl"
      />
      <label className="flex items-center justify-between gap-3 text-sm muted">
        Dato
        <input name="dato" type="date" required defaultValue={idag} className="input w-auto" />
      </label>
      <Send className="btn-primary w-full py-3 text-base">Lagre km-stand</Send>
      </div>
    </Skjema>
  );
}
