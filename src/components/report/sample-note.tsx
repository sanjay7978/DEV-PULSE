import { ShieldCheck } from "lucide-react";
import { authLoginHref } from "@/lib/auth-return";

/** Under a tool on the landing sample: where it runs, and what signing in adds. */
export function SampleNote({ path, signedIn, adds }: { path: "/dashboard" | "/resume-check"; signedIn: boolean; adds: string }) {
  return (
    <p className="flex items-start gap-2 text-xs text-muted-foreground" data-testid="sample-note">
      <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
      <span>
        This example runs in your browser: nothing you type is sent or stored.{" "}
        <a href={signedIn ? path : authLoginHref(path)} className="font-medium text-foreground underline underline-offset-2 hover:text-primary">
          {signedIn ? "Open the full tool" : "Sign in"}
        </a>{" "}
        {adds}
      </span>
    </p>
  );
}
