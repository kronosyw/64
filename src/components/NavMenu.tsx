"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { NavGroup, NavLink } from "@/lib/nav-config";
import {
  groupHasActivePath,
  isLinkActive,
  sectionHasActivePath,
} from "@/lib/nav-utils";

function NavLeaf({
  link,
  pathname,
  onNavigate,
  sub,
}: {
  link: NavLink;
  pathname: string;
  onNavigate?: () => void;
  sub?: boolean;
}) {
  const active = isLinkActive(pathname, link);
  return (
    <Link
      href={link.href}
      onClick={onNavigate}
      className={`nav-side ${sub ? "nav-side-sub" : ""} ${active ? "nav-side-active" : "nav-side-idle"}`}
      aria-current={active ? "page" : undefined}
    >
      {link.label}
    </Link>
  );
}

export function NavMenu({
  groups,
  pathname,
  onNavigate,
}: {
  groups: NavGroup[];
  pathname: string;
  onNavigate?: () => void;
}) {
  const showLabels = groups.length > 1 || (groups[0]?.links.length ?? 0) > 1;

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const next: Record<string, boolean> = {};
    for (const group of groups) {
      for (const section of group.sections ?? []) {
        if (section.collapsible === false) continue;
        const key = `${group.id}:${section.id}`;
        next[key] = sectionHasActivePath(pathname, section);
      }
    }
    setOpenSections(next);
  }, [pathname, groups]);

  function toggleSection(key: string) {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <nav className="nav-menu flex flex-col" aria-label="주요 메뉴">
      {groups.map((group) => {
        const groupActive = groupHasActivePath(pathname, group);
        return (
          <div key={group.id} className="nav-group">
            {showLabels ? (
              <p
                className={`nav-group-label ${groupActive ? "text-ink" : ""}`}
                id={`nav-group-${group.id}`}
              >
                {group.label}
              </p>
            ) : null}

            <div
              className="flex flex-col gap-px"
              role="group"
              aria-labelledby={showLabels ? `nav-group-${group.id}` : undefined}
            >
              {group.links.map((link) => {
                const active = isLinkActive(pathname, link);
                const childActive = link.children?.some((child) => isLinkActive(pathname, child));
                return (
                  <div key={link.href} className="flex flex-col gap-px">
                    <Link
                      href={link.href}
                      onClick={onNavigate}
                      className={`nav-side ${active ? "nav-side-active" : childActive ? "nav-side-section" : "nav-side-idle"}`}
                      aria-current={active ? "page" : undefined}
                    >
                      {link.label}
                    </Link>
                    {link.children?.map((child) => (
                      <NavLeaf key={child.href} link={child} pathname={pathname} onNavigate={onNavigate} sub />
                    ))}
                  </div>
                );
              })}

              {group.sections?.map((section) => {
                const sectionKey = `${group.id}:${section.id}`;
                const isOpen = openSections[sectionKey] ?? sectionHasActivePath(pathname, section);
                const sectionActive = sectionHasActivePath(pathname, section);
                const singleLink = section.links.length === 1;

                if (singleLink) {
                  const link = section.links[0];
                  return (
                    <NavLeaf key={sectionKey} link={link} pathname={pathname} onNavigate={onNavigate} />
                  );
                }

                if (section.collapsible === false) {
                  return (
                    <div key={sectionKey} className="nav-section">
                      <p
                        className={`nav-section-label ${sectionActive ? "nav-section-label-active" : ""}`}
                      >
                        {section.label}
                      </p>
                      <div className="nav-section-links flex flex-col gap-px">
                        {section.links.map((link) => (
                          <NavLeaf
                            key={link.href}
                            link={link}
                            pathname={pathname}
                            onNavigate={onNavigate}
                            sub
                          />
                        ))}
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={sectionKey} className="nav-section">
                    <button
                      type="button"
                      className={`nav-section-toggle ${sectionActive ? "nav-section-toggle-active" : ""}`}
                      aria-expanded={isOpen}
                      onClick={() => toggleSection(sectionKey)}
                    >
                      <span>{section.label}</span>
                      <span className="nav-section-chevron" aria-hidden>
                        {isOpen ? "▾" : "▸"}
                      </span>
                    </button>
                    {isOpen ? (
                      <div className="nav-section-links flex flex-col gap-px">
                        {section.links.map((link) => (
                          <NavLeaf
                            key={link.href}
                            link={link}
                            pathname={pathname}
                            onNavigate={onNavigate}
                            sub
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}