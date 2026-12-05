"use client";

import { motion, useScroll, useSpring } from "motion/react";
import { useReducedMotion } from "@/components/motion/use-reduced-motion";
import { SPRING_SCROLL } from "@/components/motion/tokens";

/** A hairline at the top that fills as you scroll. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, SPRING_SCROLL);
  const reduced = useReducedMotion();
  if (reduced) return null;
  return (
    <motion.div
      aria-hidden="true"
      data-print-hide
      style={{ scaleX }}
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-primary"
    />
  );
}
