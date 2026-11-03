"use client";

import { cn } from "@/lib/utils";

/** A card whose border and surface glow under the cursor (the `.spotlight` CSS reads --mx/--my). */
export function Spotlight({ className, children, as: Tag = "div", ...props }: React.HTMLAttributes<HTMLElement> & { as?: "div" | "li" | "section" | "article" }) {
  return (
    <Tag
      {...props}
      className={cn("spotlight", className)}
      onMouseMove={(event: React.MouseEvent<HTMLElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
        event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
      }}
    >
      {children}
    </Tag>
  );
}
