"use client";

import { Download } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/**
 * "Download PDF" via the browser's print dialog (Save as PDF), styled by the
 * print rules in globals.css. No PDF library needed. Evidence panels are
 * opened before printing and restored afterwards, including for Ctrl/Cmd+P.
 */
export function PrintButton({ fileName }: { fileName: string }) {
  useEffect(() => {
    let closed: HTMLDetailsElement[] = [];
    let title = document.title;

    const before = () => {
      closed = [...document.querySelectorAll<HTMLDetailsElement>("article details:not([open])")];
      closed.forEach((details) => (details.open = true));
      title = document.title;
      // Browsers use the document title as the default PDF file name.
      document.title = fileName;
    };
    const after = () => {
      closed.forEach((details) => (details.open = false));
      closed = [];
      document.title = title;
    };

    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [fileName]);

  return (
    <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
      <Download aria-hidden="true" className="size-4" />
      Download PDF
    </Button>
  );
}
