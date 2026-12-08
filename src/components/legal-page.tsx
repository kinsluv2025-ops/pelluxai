import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BrandLogo } from "@/components/brand-logo";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <article className="mx-auto max-w-2xl space-y-5 text-sm leading-relaxed text-muted-foreground [&_h2]:mt-8 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-foreground">
        <Link to="/" aria-label="Pellux AI home">
          <BrandLogo imageClassName="h-12 max-w-40" />
        </Link>
        <h1 className="text-3xl font-semibold text-foreground">{title}</h1>
        <p className="text-xs">Last updated: {updated}</p>
        {children}
        <p className="pt-8">
          <Link to="/auth" search={{ mode: "signin" }} className="text-primary hover:underline">
            Back to sign up
          </Link>
        </p>
      </article>
    </main>
  );
}
