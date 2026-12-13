"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useId, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { roleLabel } from "@/lib/roles";
import { SignOutButton } from "@/components/SignOutButton";
import { VAULT_NAV_GROUP_LABEL, VAULT_NAV_ITEMS, VAULT_NAV_ROLES } from "@/lib/vault-nav";

type NavLink = {
  href: string;
  label: string;
  roles: string[];
  /** 하위 경로와 구분할 때 true (예: /vault vs /vault/suppliers) */
  exact?: boolean;
  children?: NavLink[];
};

type NavGroup = {
  id: string;
  label: string;
  links: NavLink[];
};

/** 업무 흐름 기준 그룹: 운영 → 인력 → 성과 → 관리 */
const NAV_GROUPS: NavGroup[] = [
  {
    id: "ops",
    label: "운영",
    links: [
      { href: "/", label: "일정", roles: ["SUPERADMIN", "OWNER", "MANAGER", "STAFF", "PARTTIME"] },
      { href: "/payroll/slip", label: "내 급여", roles: ["SUPERADMIN", "OWNER", "MANAGER", "STAFF", "PARTTIME"] },
      { href: "/board", label: "게시판", roles: ["SUPERADMIN", "OWNER", "MANAGER"] },
    ],
  },
  {
    id: "hr",
    label: "인력",
    links: [
      { href: "/attendance", label: "근태", roles: ["SUPERADMIN", "OWNER", "MANAGER"] },
      { href: "/employees", label: "직원", roles: ["SUPERADMIN", "OWNER", "MANAGER"] },
      { href: "/payroll", label: "급여", roles: ["SUPERADMIN", "OWNER", "MANAGER"] },
    ],
  },
  {
    id: "growth",
    label: "성과",
    links: [
      { href: "/statistics", label: "통계", roles: ["SUPERADMIN", "OWNER", "MANAGER"] },
      { href: "/ads", label: "광고", roles: ["SUPERADMIN", "OWNER", "MANAGER"] },
    ],
  },
  {
    id: "vault",
    label: VAULT_NAV_GROUP_LABEL,
    links: VAULT_NAV_ITEMS.map((item) => ({
      href: item.href,
      label: item.label,
      exact: item.exact,
      roles: [...VAULT_NAV_ROLES],
    })),
  },
  {
    id: "branch",
    label: "지점",
    links: [
      { href: "/my-branch", label: "내 지점 정보", roles: ["SUPERADMIN", "OWNER"] },
      { href: "/branches", label: "지점 관리", roles: ["SUPERADMIN", "OWNER"] },
    ],
  },
  {
    id: "account",
    label: "계정",
    links: [{ href: "/settings", label: "비밀번호 변경", roles: ["SUPERADMIN", "OWNER", "MANAGER"] }],
  },
];

function isActivePath(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isLinkActive(pathname: string, link: NavLink) {
  if (link.exact) return pathname === link.href;
  return isActivePath(pathname, link.href);
}

function filterNavLink(link: NavLink, role: string): NavLink | null {
  if (role && !link.roles.includes(role)) return null;
  const children = link.children
    ?.map((child) => filterNavLink(child, role))
    .filter((child): child is NavLink => child !== null);
  return {
    ...link,
    children: children?.length ? children : undefined,
  };
}

function filterGroups(role: string): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    links: group.links
      .map((link) => filterNavLink(link, role))
      .filter((link): link is NavLink => link !== null),
  })).filter((group) => group.links.length > 0);
}

function currentPageLabel(pathname: string, groups: NavGroup[]) {
  for (const group of groups) {
    for (const link of group.links) {
      for (const child of link.children ?? []) {
        if (isLinkActive(pathname, child)) return child.label;
      }
      if (isLinkActive(pathname, link)) return link.label;
    }
  }
  return "메뉴";
}

function NavMenu({
  groups,
  pathname,
  onNavigate,
}: {
  groups: NavGroup[];
  pathname: string;
  onNavigate?: () => void;
}) {
  const showLabels = groups.length > 1 || (groups[0]?.links.length ?? 0) > 1;

  return (
    <nav className="flex flex-col gap-0" aria-label="주요 메뉴">
      {groups.map((group) => (
        <div key={group.id} className="nav-group">
          {showLabels ? (
            <p className="nav-group-label" id={`nav-group-${group.id}`}>
              {group.label}
            </p>
          ) : null}
          <div
            className="flex flex-col gap-0.5"
            role="group"
            aria-labelledby={showLabels ? `nav-group-${group.id}` : undefined}
          >
            {group.links.map((link) => {
              const active = isLinkActive(pathname, link);
              const childActive = link.children?.some((child) => isLinkActive(pathname, child));
              return (
                <div key={link.href} className="flex flex-col gap-0.5">
                  <Link
                    href={link.href}
                    onClick={onNavigate}
                    className={`nav-side ${active ? "nav-side-active" : childActive ? "nav-side-section" : "nav-side-idle"}`}
                    aria-current={active ? "page" : undefined}
                  >
                    {link.label}
                  </Link>
                  {link.children?.map((child) => {
                    const subActive = isLinkActive(pathname, child);
                    return (
                      <Link
                        key={child.href}
                        href={child.href}
                        onClick={onNavigate}
                        className={`nav-side nav-side-sub ${subActive ? "nav-side-active" : "nav-side-idle"}`}
                        aria-current={subActive ? "page" : undefined}
                      >
                        {child.label}
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function SidebarBrand() {
  return (
    <div className="flex items-center gap-3 px-4 py-4">
      <BrandMark size={36} />
      <div className="min-w-0">
        <Link href="/" className="block text-lg font-bold tracking-tight text-foreground">
          잉잉관리자
        </Link>
        <p className="text-xs text-muted">운영 데스크</p>
      </div>
    </div>
  );
}

function SidebarFooter({ name, role }: { name: string; role: string }) {
  return (
    <div className="mt-auto border-t border-line px-4 py-4">
      <p className="truncate text-sm font-medium text-foreground">{name || "계정"}</p>
      {role ? <p className="mt-0.5 truncate text-xs text-muted">{roleLabel(role)}</p> : null}
      <div className="mt-3 [&_button]:w-full">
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
      <aside className="app-sidebar no-print sticky top-0 hidden h-screen w-60 shrink-0 md:flex">
        <SidebarBrand />
        <div className="flex-1 overflow-y-auto py-1 pb-3">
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
              className="app-sidebar absolute inset-y-0 left-0 flex w-[min(18rem,88vw)] flex-col shadow-lift"
            >
              <div className="flex items-center justify-between gap-2 border-b border-line pr-2">
                <div id={titleId}>
                  <SidebarBrand />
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
              <div className="flex-1 overflow-y-auto py-3">
                <NavMenu groups={groups} pathname={pathname} onNavigate={() => setMenuOpen(false)} />
              </div>
              <SidebarFooter name={name} role={role} />
            </div>
          </div>
        ) : null}

        <main className={`desk-main ${mainMaxWidth}`}>
          {children}
        </main>
      </div>
    </div>
  );
}
