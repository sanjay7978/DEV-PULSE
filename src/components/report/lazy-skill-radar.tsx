"use client";

import dynamic from "next/dynamic";

/** Recharts is ~100 kB; load it after the page is interactive. Same height as the chart to avoid layout shift. */
export const LazySkillRadar = dynamic(() => import("./skill-radar").then((module) => module.SkillRadar), {
  ssr: false,
  loading: () => <div className="h-64" aria-hidden="true" />,
});
