import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 rounded-md">
      <svg aria-hidden="true" viewBox="0 0 32 32" className="size-7">
        <rect width="32" height="32" rx="7" fill="var(--foreground)" />
        <path d="M5 17h5l2.5-7 4 13 3-9 1.5 3H27" fill="none" stroke="var(--primary)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="whitespace-nowrap text-[15px] font-semibold tracking-tight">
        DevPulse <span className="font-display text-lg font-normal italic text-primary">AI</span>
      </span>
    </Link>
  );
}
