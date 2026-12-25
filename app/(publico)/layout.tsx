import Link from "next/link";
import type { ReactNode } from "react";
import { PUBLIC_NAV, SITE_NAME } from "@/lib/site";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-auto min-h-screen bg-background text-foreground">
      <header className="border-border/60 border-b">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-6 px-5 py-4">
          <Link
            className="flex items-center gap-2 font-semibold tracking-tight"
            href="/producto"
          >
            <span aria-hidden className="size-2.5 rounded-full bg-brand" />
            {SITE_NAME}
          </Link>
          <nav
            aria-label="Secciones"
            className="flex items-center gap-5 text-sm"
          >
            {PUBLIC_NAV.map((item) => (
              <Link
                className="text-muted-foreground transition-colors hover:text-foreground"
                href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            ))}
            <Link
              className="rounded-md border border-border px-3 py-1.5 font-medium transition-colors hover:bg-muted"
              href="/login"
            >
              Entrar
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-5 py-12">{children}</main>

      <footer className="mt-8 border-border/60 border-t">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-5 py-8 text-muted-foreground text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>
            {SITE_NAME} · Automatización de procesos para pymes de Argentina y
            LatAm
          </p>
          <p className="text-xs">
            Producto en desarrollo activo. Los flujos se acuerdan caso por caso.
          </p>
        </div>
      </footer>
    </div>
  );
}
