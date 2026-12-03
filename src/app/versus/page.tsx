import { redirect } from "next/navigation";

type Search = Promise<{ a?: string | string[]; b?: string | string[] }>;

/** Versus now lives in Compare's battle mode; old links keep their pair. */
export default async function VersusPage({ searchParams }: { searchParams: Search }) {
  const { a, b } = await searchParams;
  const query = new URLSearchParams({ mode: "battle" });
  if (typeof a === "string") query.set("a", a);
  if (typeof b === "string") query.set("b", b);
  redirect(`/compare?${query}`);
}
