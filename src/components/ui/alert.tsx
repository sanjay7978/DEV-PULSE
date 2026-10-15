import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva("flex items-start gap-3 rounded-lg border p-4 text-sm", {
  variants: {
    variant: {
      danger: "border-danger/30 bg-danger-soft text-danger",
      warning: "border-warning/30 bg-warning-soft text-warning",
      info: "border-border bg-muted text-foreground",
    },
  },
  defaultVariants: { variant: "danger" },
});

export function Alert({ className, variant, role = "alert", ...props }: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return <div role={role} className={cn(alertVariants({ variant }), className)} {...props} />;
}
