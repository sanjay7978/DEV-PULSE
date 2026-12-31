"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/components/motion/use-reduced-motion";

/**
 * The 60-second product demo (recorded by `npm run demo:video`). Muted and
 * looping, it plays only while on screen and loads nothing until it's near.
 * With reduced motion it never autoplays: the poster shows, with controls.
 */
export function DemoVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const reduced = useReducedMotion();
  const [near, setNear] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setNear(true);
        if (reduced) return;
        if (entry.intersectionRatio >= 0.35) void video.play().catch(() => undefined);
        else video.pause();
      },
      { threshold: [0, 0.35], rootMargin: "300px 0px" },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [reduced]);

  return (
    <video
      ref={ref}
      className="aspect-[8/5] w-full rounded-xl border border-border bg-night shadow-float"
      poster="/demo/poster.jpg"
      muted
      loop
      playsInline
      preload={near ? "metadata" : "none"}
      controls={reduced}
      aria-label="A one-minute tour of DevPulse: analyzing a profile, the code constellation, proof of a skill, Year in code, the developer card and matching the sample against a job"
      data-testid="demo-video"
    >
      <source src="/demo/devpulse-demo.webm" type="video/webm" />
      <source src="/demo/devpulse-demo.mp4" type="video/mp4" />
    </video>
  );
}
