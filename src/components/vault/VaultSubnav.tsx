"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/vault", label: "자료실", exact: true },
  { href: "/vault/suppliers", label: "매입처 관리", exact: false },
];

export function VaultSubnav() {
  const pathname = usePathname();
  return (
    <nav aria-label="자료실 메뉴" className="desk-toolbar mb-0 overflow-x-auto">
      {ITEMS.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`desk-chip shrink-0 ${active ? "desk-chip-active" : "desk-chip-idle"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}