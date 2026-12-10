import Link from "next/link";

import { SITE } from "@/lib/site";

export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4">
      <Link
        href="/"
        className="flex items-baseline gap-2 rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="font-display text-2xl text-primary">{SITE.nameDevanagari}</span>
        <span className="text-sm font-semibold tracking-wide text-foreground">{SITE.name}</span>
      </Link>
      <nav aria-label="Main">
        <Link
          href="/my-gifts"
          className="rounded-md px-2 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          My gifts
        </Link>
      </nav>
    </header>
  );
}
