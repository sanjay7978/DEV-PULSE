import type { StarPosition } from "./sky-renderer";

/** The smallest button, in px. */
const MIN_BUTTON_SIZE = 28;
/** How far a star may move, in px, before the buttons follow. */
export const MAX_BUTTON_DRIFT = 4;

type StarButton = Pick<HTMLButtonElement, "hidden"> & { style: Pick<CSSStyleDeclaration, "transform" | "width" | "height"> };

/**
 * Keeps each invisible button on its star. Moving them costs the browser more
 * than drawing the sky, so all of them move together, and only once one has
 * drifted `MAX_BUTTON_DRIFT` px from its star: far less than a button's size.
 * The hovered or focused star's button follows every frame, for its focus ring.
 */
export function moveButtons(buttons: ReadonlyMap<string, StarButton>, activeRef: { readonly current: string | null }) {
  const placed = new WeakMap<StarButton, StarPosition>();
  const drifted = (button: StarButton, { x, y, r, visible }: StarPosition) => {
    const at = placed.get(button);
    if (!at || at.visible !== visible) return true;
    return visible && Math.max(Math.abs(at.x - x), Math.abs(at.y - y)) + Math.abs(at.r - r) > MAX_BUTTON_DRIFT;
  };
  const place = (button: StarButton, position: StarPosition) => {
    const size = Math.max(MIN_BUTTON_SIZE, position.r * 2 + 10);
    button.style.transform = `translate(${position.x - size / 2}px, ${position.y - size / 2}px)`;
    button.style.width = `${size}px`;
    button.style.height = `${size}px`;
    if (button.hidden === position.visible) button.hidden = !position.visible;
    placed.set(button, { ...position });
  };
  return (positions: Map<string, StarPosition>) => {
    let all = false;
    for (const [name, position] of positions) {
      const button = buttons.get(name);
      if (button && drifted(button, position)) {
        all = true;
        break;
      }
    }
    for (const [name, position] of positions) {
      const button = buttons.get(name);
      if (button && (all || name === activeRef.current)) place(button, position);
    }
  };
}
