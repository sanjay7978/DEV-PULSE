"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./button";

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  hint?: string;
  onSelect: () => void;
}

/**
 * A button that opens a short list of actions. Keyboard: Enter/Space/↓ open it
 * on the first item, ↑/↓/Home/End move, Escape or Tab closes it and focus goes
 * back to the button. A click outside closes it too.
 */
export function ActionMenu({
  label,
  icon,
  items,
  className,
  testId,
}: {
  label: string;
  icon?: React.ReactNode;
  items: ActionMenuItem[];
  className?: string;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const itemsEls = () => Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
  const focusItem = (index: number) => {
    const els = itemsEls();
    els[(index + els.length) % els.length]?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  return (
    <div ref={root} className={cn("relative", className)}>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        data-testid={testId}
        onClick={() => {
          setOpen((value) => !value);
          if (!open) requestAnimationFrame(() => focusItem(0));
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            requestAnimationFrame(() => focusItem(0));
          }
        }}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        {icon}
        {label}
        <ChevronDown aria-hidden="true" className={cn("size-3.5 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      <div
        id={menuId}
        role="menu"
        aria-label={label}
        hidden={!open}
        onKeyDown={(event) => {
          const els = itemsEls();
          const index = els.indexOf(document.activeElement as HTMLButtonElement);
          if (event.key === "ArrowDown") {
            event.preventDefault();
            focusItem(index + 1);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            focusItem(index - 1);
          } else if (event.key === "Home") {
            event.preventDefault();
            focusItem(0);
          } else if (event.key === "End") {
            event.preventDefault();
            focusItem(els.length - 1);
          } else if (event.key === "Escape") {
            event.preventDefault();
            close();
          } else if (event.key === "Tab") close(false);
        }}
        className="menu-in absolute left-0 top-full z-40 mt-1.5 w-64 rounded-lg border border-border bg-card p-1 shadow-float"
      >
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-testid={`menu-${item.id}`}
            onClick={() => {
              close(false);
              item.onSelect();
            }}
            className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted"
          >
            {item.icon && <span className="mt-0.5 text-muted-foreground [&_svg]:size-4">{item.icon}</span>}
            <span className="min-w-0">
              <span className="block font-medium">{item.label}</span>
              {item.hint && <span className="block text-xs text-muted-foreground">{item.hint}</span>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
