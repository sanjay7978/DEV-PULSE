"use client";

import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";

/**
 * For heavy native <dialog>s: render the body only once the dialog has been
 * opened, and keep it after that (so its state survives closing). Call
 * `markOpened()` right before `showModal()`; it commits the body synchronously
 * so focus lands inside it.
 */
export function useOpenedOnce(initial = false): readonly [boolean, () => void] {
  const [opened, setOpened] = useState(initial);
  const openedRef = useRef(initial);
  const markOpened = useCallback(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    flushSync(() => setOpened(true));
  }, []);
  return [opened, markOpened] as const;
}
