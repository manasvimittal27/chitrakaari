import Link from "next/link";

import { SITE } from "@/lib/site";

const LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/refunds", label: "Refunds" },
  { href: "/contact", label: "Contact" },
] as const;

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t bg-muted/60">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground">
        <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-2">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="py-1 hover:text-foreground hover:underline">
              {l.label}
            </Link>
          ))}
        </nav>
        <p>
          Questions? Write to{" "}
          <a
            href={`mailto:${SITE.contactEmail}`}
            className="font-medium text-foreground underline underline-offset-4"
          >
            {SITE.contactEmail}
          </a>
        </p>
        <p>Made with love in India · {SITE.name}</p>
      </div>
    </footer>
  );
}
