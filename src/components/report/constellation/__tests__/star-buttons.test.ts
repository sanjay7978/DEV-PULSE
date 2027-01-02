import { describe, expect, it } from "vitest";
import type { StarPosition } from "../sky-renderer";
import { MAX_BUTTON_DRIFT, moveButtons } from "../star-buttons";

function sky(names: string[]) {
  let writes = 0;
  const buttons = new Map(
    names.map((name) => {
      let transform = "";
      const style = { width: "", height: "", get transform() { return transform; }, set transform(value: string) { transform = value; writes++; } };
      return [name, { hidden: false, style }] as const;
    }),
  );
  const active = { current: null as string | null };
  const frame = moveButtons(buttons, active);
  const draw = (x: number, overrides: Partial<StarPosition> = {}) => frame(new Map(names.map((name, i) => [name, { x: x + i * 100, y: 50, r: 6, visible: true, ...overrides }])));
  /** The button's centre: what a click has to hit. */
  const centre = (name: string) => Number(/translate\(([-\d.]+)px/.exec(buttons.get(name)!.style.transform)![1]) + Number.parseFloat(buttons.get(name)!.style.width) / 2;
  return { buttons, active, draw, centre, writes: () => writes };
}

describe("moveButtons", () => {
  it("never leaves a button further than the limit from its star, and rarely moves it", () => {
    const { draw, centre, writes } = sky(["a", "b"]);
    for (let i = 0; i <= 600; i++) {
      draw(i * 0.1);
      expect(Math.abs(centre("a") - i * 0.1)).toBeLessThanOrEqual(MAX_BUTTON_DRIFT + 1e-9);
      expect(Math.abs(centre("b") - 100 - i * 0.1)).toBeLessThanOrEqual(MAX_BUTTON_DRIFT + 1e-9);
    }
    expect(writes()).toBeLessThan(40);
  });

  it("follows a fast sky, and the active star, on every frame", () => {
    const fast = sky(["a"]);
    for (let i = 0; i < 10; i++) fast.draw(i * 20);
    expect(fast.centre("a")).toBe(180);

    const held = sky(["a", "b"]);
    held.draw(0);
    held.active.current = "b";
    held.draw(0.5);
    expect(held.centre("a")).toBe(0);
    expect(held.centre("b")).toBe(100.5);
  });

  it("hides and shows a button at once, and grows it with its star", () => {
    const { buttons, draw } = sky(["a"]);
    draw(0);
    draw(0, { visible: false });
    expect(buttons.get("a")!.hidden).toBe(true);
    draw(0, { visible: true });
    expect(buttons.get("a")!.hidden).toBe(false);
    draw(0, { r: 30 });
    expect(buttons.get("a")!.style.width).toBe("70px");
  });
});
