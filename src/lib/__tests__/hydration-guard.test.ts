import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { HYDRATION_GUARD } from "@/lib/hydration-guard";

type Row = [number, string?];

/** A page being parsed: `parsed()` is the moment the browser reaches </html>. */
function page(readyState = "loading") {
  const listeners = new Set<() => void>();
  const document = {
    readyState,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  const self: { __next_f?: Row[] } = {};
  vm.runInNewContext(HYDRATION_GUARD, { self, document });
  return {
    push: (row: Row) => (self.__next_f = self.__next_f ?? []).push(row),
    /** What Next.js does when its code loads. */
    start: () => {
      const seen: Row[] = [];
      const queue = (self.__next_f = self.__next_f ?? []);
      queue.forEach((row) => seen.push(row));
      queue.push = (row: Row) => seen.push(row);
      return seen;
    },
    parsed: () => {
      document.readyState = "interactive";
      [...listeners].forEach((listener) => listener());
    },
  };
}

describe("HYDRATION_GUARD", () => {
  it("holds every row until the HTML is parsed, then delivers them in order", () => {
    const { push, start, parsed } = page();
    push([0]);
    push([1, "a"]);
    const seen = start();
    push([1, "b"]);
    expect(seen).toEqual([]);
    parsed();
    expect(seen).toEqual([[0], [1, "a"], [1, "b"]]);
    push([1, "late"]);
    expect(seen.at(-1)).toEqual([1, "late"]);
  });

  it("leaves a plain queue when Next.js loads after the HTML", () => {
    const { push, start, parsed } = page();
    push([0]);
    push([1, "a"]);
    parsed();
    expect(start()).toEqual([[0], [1, "a"]]);
  });

  it("stays out of the way when the page is already parsed", () => {
    const { push, start } = page("interactive");
    push([0]);
    expect(start()).toEqual([[0]]);
  });
});
