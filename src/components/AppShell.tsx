"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useId, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { NavMenu } from "@/components/NavMenu";
import { roleLabel } from "@/lib/roles";
import { SignOutButton } from "@/components/SignOutButton";
import { currentPageLabel, filterGroups } from "@/lib/nav-utils";

function SidebarBrand({ compact }: { compact?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 px-3 ${compact ? "py-2.5" : "py-3"}`}>
      <BrandMark size={compact ? 32 : 34} />
      <div className="min-w-0">
        <Link href="/" className="block text-base font-bold tracking-tight text-foreground">
          잉잉관리자
        </Link>
        <p className="text-[11px] text-muted">운영 데스크</p>
      </div>
    </div>
  );
}

function SidebarFooter({ name, role }: { name: string; role: string }) {
  return (
    <div className="mt-auto shrink-0 border-t border-line px-3 py-2.5">
      <p className="truncate text-xs font-medium text-foreground">{name || "계정"}</p>
      {role ? <p className="mt-0.5 truncate text-[11px] text-muted">{roleLabel(role)}</p> : null}
      <div className="mt-2 [&_button]:w-full [&_button]:min-h-8 [&_button]:text-xs">
        <SignOutButton />
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data } = useSession();
  const role = data?.user?.role ?? "";
  const name = data?.user?.name ?? "";
  const groups = filterGroups(role);
  const pageLabel = currentPageLabel(pathname, groups);
  const [menuOpen, setMenuOpen] = useState(false);
  const titleId = useId();
  const isAds = pathname.startsWith("/ads");
  const isPayroll = pathname.startsWith("/payroll");
  const mainMaxWidth = isAds
    ? "max-w-[1400px]"
    : isPayroll
      ? "max-w-[1680px]"
      : "max-w-6xl";

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <div className="min-h-screen text-foreground md:flex">
      <aside className="app-sidebar no-print sticky top-0 hidden h-dvh w-[13.5rem] shrink-0 flex-col md:flex">
        <SidebarBrand />
        <div className="nav-menu-wrap min-h-0 flex-1 px-1">
          <NavMenu groups={groups} pathname={pathname} />
        </div>
        <SidebarFooter name={name} role={role} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="app-topbar no-print md:hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <BrandMark size={32} />
              <div className="min-w-0">
                <Link href="/" className="block truncate text-base font-bold tracking-tight text-foreground">
                  잉잉관리자
                </Link>
                <p className="truncate text-xs text-muted">{pageLabel}</p>
              </div>
            </div>
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-btn border border-line bg-card text-foreground hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/80"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() => setMenuOpen(true)}
            >
              <span className="sr-only">메뉴 열기</span>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
                <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </header>

        {menuOpen ? (
          <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-labelledby={titleId}>
            <button
              type="button"
              className="absolute inset-0 bg-foreground/35 backdrop-blur-[2px]"
              aria-label="메뉴 닫기"
              onClick={() => setMenuOpen(false)}
            />
            <div
              id="mobile-nav-drawer"
              className="app-sidebar absolute inset-y-0 left-0 flex w-[min(17rem,88vw)] flex-col shadow-lift"
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line pr-2">
                <div id={titleId}>
                  <SidebarBrand compact />
                </div>
                <button
                  type="button"
                  className="mr-2 inline-flex h-9 w-9 items-center justify-center rounded-btn text-muted hover:bg-paper hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/80"
                  aria-label="메뉴 닫기"
                  onClick={() => setMenuOpen(false)}
                >
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
                    <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
              <div className="nav-menu-wrap min-h-0 flex-1 overflow-y-auto px-1 py-2">
                <NavMenu groups={groups} pathname={pathname} onNavigate={() => setMenuOpen(false)} />
              </div>
              <SidebarFooter name={name} role={role} />
            </div>
          </div>
        ) : null}

        <main className={`desk-main ${mainMaxWidth}`}>{children}</main>
      </div>
    </div>
  );
}