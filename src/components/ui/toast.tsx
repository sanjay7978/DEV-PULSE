"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Small confirmation messages ("Link copied"). `toast()` can be called from
 * any client component; one <Toaster /> in the root layout shows them.
 */

const EVENT = "devpulse:toast";
const VISIBLE_MS = 2_400;

export function toast(message: string): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: message }));
}

export function Toaster() {
  const [items, setItems] = useState<Array<{ id: number; message: string }>>([]);

  useEffect(() => {
    let next = 0;
    const onToast = (event: Event) => {
      const message = (event as CustomEvent<unknown>).detail;
      if (typeof message !== "string") return;
      const id = ++next;
      setItems((current) => [...current.slice(-2), { id, message }]);
      setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), VISIBLE_MS);
    };
    window.addEventListener(EVENT, onToast);
    return () => window.removeEventListener(EVENT, onToast);
  }, []);

  return (
    <div aria-live="polite" role="status" data-print-hide className="pointer-events-none fixed inset-x-0 bottom-24 z-50 lg:bottom-6 flex flex-col items-center gap-2 px-4">
      {items.map((item) => (
        <div key={item.id} className="rise-in flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm shadow-lg" data-testid="toast">
          <Check aria-hidden="true" className="size-4 text-primary" />
          {item.message}
        </div>
      ))}
    </div>
  );
}
