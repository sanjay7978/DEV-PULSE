import { TECH_RULES } from "@/engine/rules";

const CATEGORY_TINT: Record<string, string> = {
  frontend: "var(--star-2)",
  backend: "var(--star-1)",
  database: "var(--star-other)",
  devops: "var(--star-5)",
  testing: "var(--star-4)",
  ai: "var(--star-3)",
};

/** Every technology the engine can detect from code, scrolling by. Names only, no logos. */
export function TechMarquee() {
  const items = TECH_RULES.map((rule) => ({ name: rule.name, tint: CATEGORY_TINT[rule.category] ?? "var(--star-other)" }));
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 gap-2 pr-2">
      {items.map((item) => (
        <li key={item.name} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card/60 px-3 py-1 font-mono text-xs text-muted-foreground">
          <span aria-hidden="true" className="size-2 rounded-full" style={{ background: item.tint }} />
          {item.name}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="marquee-mask overflow-hidden" aria-label={`${items.length} technologies detected from code`} role="group">
      <div className="marquee flex w-max">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
