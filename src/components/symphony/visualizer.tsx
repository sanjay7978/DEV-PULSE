"use client";

import { useEffect, useRef } from "react";

/**
 * Frequency bars from the synth's AnalyserNode. Draws only while `active`
 * (playing, on screen); the parent hides it under reduced motion.
 */
export function Visualizer({ analyser, active }: { analyser: AnalyserNode | null; active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const ratio = Math.min(1.5, window.devicePixelRatio || 1);
    const width = element.clientWidth;
    const height = element.clientHeight;
    element.width = Math.round(width * ratio);
    element.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const styles = getComputedStyle(element);
    const colors = [1, 2, 3, 4, 5].map((index) => styles.getPropertyValue(`--star-${index}`).trim() || "#56d364");

    const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const bars = 48;
    let frame = 0;
    const draw = () => {
      context.clearRect(0, 0, width, height);
      if (analyser && bins) analyser.getByteFrequencyData(bins);
      const gap = 3;
      const barWidth = (width - gap * (bars - 1)) / bars;
      for (let index = 0; index < bars; index++) {
        const value = bins ? bins[Math.floor((index / bars) ** 1.6 * bins.length * 0.85)] / 255 : 0;
        const barHeight = Math.max(2, value * height);
        context.fillStyle = colors[Math.floor((index / bars) * colors.length)];
        context.globalAlpha = 0.35 + value * 0.65;
        context.fillRect(index * (barWidth + gap), height - barHeight, barWidth, barHeight);
      }
      context.globalAlpha = 1;
      if (active) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [analyser, active]);

  return <canvas ref={canvas} className="h-16 w-full" aria-hidden="true" data-testid="symphony-visualizer" />;
}
