"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { commitField } from "@/lib/commit-field";
import { pluralize } from "@/lib/wrapped";

const CELL = 10;
const SQUARE = 7.5;

/** One square per commit, filled row by row the first time it scrolls into view (`.commit-field` in globals.css). */
function CommitSquares({ repo, commits }: { repo: string; commits: number }) {
  const { columns, rows, squares, unit } = commitField(commits);
  const width = columns * CELL - (CELL - SQUARE);
  const height = rows * CELL - (CELL - SQUARE);
  const full = Math.floor(squares / columns);
  const rest = squares - full * columns;
  return (
    <figure className="flex h-full flex-col justify-center gap-3" data-testid="commit-field">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${pluralize(commits, "commit")} in ${repo}, drawn as squares`} className="commit-field mx-auto max-h-72 w-full">
        <defs>
          <pattern id="commit-square" width={CELL} height={CELL} patternUnits="userSpaceOnUse">
            <rect width={SQUARE} height={SQUARE} rx="1.5" fill="var(--contrib-3)" />
          </pattern>
        </defs>
        {full > 0 && <rect width={width} height={full * CELL - (CELL - SQUARE)} fill="url(#commit-square)" />}
        {rest > 0 && <rect y={full * CELL} width={rest * CELL - (CELL - SQUARE)} height={SQUARE} fill="url(#commit-square)" />}
      </svg>
      <figcaption className="text-center text-xs text-night-muted">{unit === 1 ? "One square per commit" : `One square per ${unit.toLocaleString("en-US")} commits`}</figcaption>
    </figure>
  );
}

/** The repository's own social image, or its commits as squares when it has none or the image doesn't load. */
export function BuildPicture({ repo, commits, image }: { repo: string; commits: number; image: string | null }) {
  const ref = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState(false);
  // An image that failed before hydration fires no event here.
  useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth === 0) setBroken(true);
  }, []);
  if (!image || broken) return <CommitSquares repo={repo} commits={commits} />;
  return (
    <Image ref={ref} src={image} alt={`${repo}'s own image on GitHub`} width={1280} height={640} sizes="(min-width: 768px) 480px, 90vw" onError={() => setBroken(true)} className="h-auto w-full rounded-lg border border-night-border" data-testid="build-image" />
  );
}
