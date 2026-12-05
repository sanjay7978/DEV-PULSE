/**
 * Motion tokens for JavaScript-driven motion (`motion/react`), the twin of the
 * CSS tokens in globals.css. Springs live only here; a unit test checks that
 * no other file sets its own stiffness or cubic-bezier curve.
 */

/** Interaction family: sliding indicators (tab underline, active nav item). */
export const SPRING = { type: "spring", stiffness: 500, damping: 38 } as const;
/** Softer arrival for floating UI (the tools dock). */
export const SPRING_SOFT = { type: "spring", stiffness: 300, damping: 30 } as const;
/** The dock's magnification follows the pointer quickly with a little give. */
export const SPRING_MAGNIFY = { stiffness: 380, damping: 26, mass: 0.2 } as const;
/** Smoothing for scroll-linked values (the reading progress bar). */
export const SPRING_SCROLL = { stiffness: 200, damping: 40, restDelta: 0.001 } as const;
/** Entrance family as a motion easing array (same curve as --ease-out-expo). */
export const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;
