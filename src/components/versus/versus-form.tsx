"use client";

import { LoaderCircle, Swords } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { SideStatus } from "@/components/compare/comparer";
import { useTwoAnalyses } from "@/components/compare/use-two-analyses";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { versusPath } from "@/lib/versus";

/** Two usernames in, both analysed (cached ones are instant), then off to the arena. */
export function VersusForm({ initialA = "", initialB = "" }: { initialA?: string; initialB?: string }) {
  const router = useRouter();
  const [inputs, setInputs] = useState<[string, string]>([initialA, initialB]);
  const { names, sides, validation, run, loading } = useTwoAnalyses();
  const [going, setGoing] = useState(false);

  const fight = async (a: string, b: string) => {
    const pair = await run(a, b);
    if (!pair) return;
    setGoing(true);
    router.push(versusPath(pair[0], pair[1]));
  };

  useEffect(() => {
    if (initialA && initialB) void fight(initialA, initialB);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for the URL's pair.
  }, [initialA, initialB]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void fight(inputs[0], inputs[1]);
  }

  const busy = loading || going;
  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} noValidate className="gh-box flex max-w-3xl flex-col gap-3 p-4 sm:flex-row sm:items-end" data-testid="versus-form">
        {[0, 1].map((index) => (
          <div key={index} className="flex-1">
            <label htmlFor={`versus-${index}`} className="text-sm font-medium">
              {index === 0 ? "Challenger" : "Opponent"}
            </label>
            <Input
              id={`versus-${index}`}
              className="mt-2 font-mono"
              placeholder="github username"
              autoCapitalize="none"
              spellCheck={false}
              value={inputs[index]}
              disabled={busy}
              onChange={(event) => {
                const value = event.target.value.replace(/^@|^https?:\/\/github\.com\//i, "");
                setInputs((current) => (index === 0 ? [value, current[1]] : [current[0], value]));
              }}
            />
          </div>
        ))}
        <Button type="submit" size="lg" disabled={busy || !inputs[0].trim() || !inputs[1].trim()} className="sm:min-w-36">
          {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Swords aria-hidden="true" className="size-4" />}
          Fight
        </Button>
      </form>
      {validation && <p className="text-sm text-danger">{validation}</p>}
      <div aria-live="polite" className="space-y-1">
        {sides.map((side, index) => (
          <SideStatus key={index} username={names[index]} side={side} />
        ))}
      </div>
    </div>
  );
}
