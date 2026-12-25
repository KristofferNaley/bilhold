import { redirect } from "next/navigation";

/** «Rediger bil» er nå en modal på bilsiden. Gamle lenker (inkl. ?vrak=1) sendes dit. */
export default async function RedigerBil({ params, searchParams }: PageProps<"/biler/[id]/rediger">) {
  const id = Number((await params).id);
  const vrak = (await searchParams).vrak === "1";
  redirect(`/biler/${id}?rediger=${vrak ? "kjop&vrak=1" : "grunndata"}`);
}
