"use client";

import { Download } from "lucide-react";
import { useEffect } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { PRINT_ALL_EVENT, preparePrint } from "./print-mode";

/**
 * "Print / save as PDF" via the browser's print dialog (Save as PDF), styled by the
 * print rules in globals.css. No PDF library needed. Tabs that haven't been
 * opened are mounted first (`preparePrint`). Evidence panels are
 * opened before printing and restored afterwards, including for Ctrl/Cmd+P.
 */
export function PrintButton({ fileName }: { fileName: string }) {
  useEffect(() => {
    let closed: HTMLDetailsElement[] = [];
    let title = document.title;

    const before = () => {
      // Ctrl/Cmd+P: mount unopened tabs now, so their evidence panels open too.
      flushSync(() => window.dispatchEvent(new Event(PRINT_ALL_EVENT)));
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
    <Button type="button" variant="outline" size="sm" onClick={() => void preparePrint().then(() => window.print())}>
      <Download aria-hidden="true" className="size-4" />
      Print / save as PDF
    </Button>
  );
}
