import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ModeToggle from "@/shared/components/theme/mode-toggle";

export const LEGAL_UPDATED = "December 25, 2026";
export const CONTACT_EMAIL = "work.xyz.09@gmail.com";

export function LegalDocument({
  title,
  related,
  children,
}: {
  title: string;
  related: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <div className="bg-background min-h-screen px-4 py-6 sm:px-6 sm:py-10">
      <header className="mx-auto mb-8 flex max-w-3xl items-center justify-between gap-4">
        <Link
          href="/"
          className="rounded-md text-lg font-semibold tracking-tight"
        >
          GitVision
        </Link>
        <ModeToggle />
      </header>
      <main className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="text-muted-foreground hover:text-foreground mb-6 inline-flex min-h-10 items-center gap-2 rounded-md text-sm"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to home
        </Link>
        <article className="border-border bg-card rounded-2xl border p-5 sm:p-8 md:p-10">
          <h1 className="text-foreground text-3xl font-semibold tracking-tight sm:text-4xl">
            {title}
          </h1>
          <p className="text-muted-foreground mt-3 text-sm">
            Last updated: <time dateTime="2026-12-25">{LEGAL_UPDATED}</time>
          </p>
          <div className="text-muted-foreground [&_h2]:text-foreground [&_a]:text-foreground mt-8 space-y-8 text-sm leading-7 [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mb-3 [&_h2]:text-lg [&_h2]:font-semibold">
            {children}
          </div>
          <footer className="border-border mt-10 flex flex-wrap gap-4 border-t pt-6 text-sm">
            <Link
              href={related.href}
              className="text-foreground rounded-sm underline underline-offset-4"
            >
              {related.label}
            </Link>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-foreground rounded-sm underline underline-offset-4"
            >
              Contact us
            </a>
          </footer>
        </article>
      </main>
    </div>
  );
}
