import { NAV_GROUPS, type NavGroup, type NavLink, type NavSection } from "@/lib/nav-config";

export function isActivePath(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isLinkActive(pathname: string, link: NavLink) {
  if (link.exact) return pathname === link.href;
  return isActivePath(pathname, link.href);
}

export function filterNavLink(link: NavLink, role: string): NavLink | null {
  if (role && !link.roles.includes(role)) return null;
  const children = link.children
    ?.map((child) => filterNavLink(child, role))
    .filter((child): child is NavLink => child !== null);
  return {
    ...link,
    children: children?.length ? children : undefined,
  };
}

function filterSection(section: NavSection, role: string): NavSection | null {
  const links = section.links
    .map((link) => filterNavLink(link, role))
    .filter((link): link is NavLink => link !== null);
  if (!links.length) return null;
  return { ...section, links };
}

export function filterGroups(role: string): NavGroup[] {
  return NAV_GROUPS.map((group) => {
    const links = group.links
      .map((link) => filterNavLink(link, role))
      .filter((link): link is NavLink => link !== null);
    const sections = group.sections
      ?.map((section) => filterSection(section, role))
      .filter((section): section is NavSection => section !== null);
    return { ...group, links, sections: sections?.length ? sections : undefined };
  }).filter((group) => group.links.length > 0 || (group.sections?.length ?? 0) > 0);
}

export function groupHasActivePath(pathname: string, group: NavGroup) {
  for (const link of group.links) {
    if (isLinkActive(pathname, link)) return true;
    if (link.children?.some((c) => isLinkActive(pathname, c))) return true;
  }
  for (const section of group.sections ?? []) {
    if (section.links.some((l) => isLinkActive(pathname, l))) return true;
  }
  return false;
}

export function sectionHasActivePath(pathname: string, section: NavSection) {
  return section.links.some((l) => isLinkActive(pathname, l));
}

export function currentPageLabel(pathname: string, groups: NavGroup[]) {
  for (const group of groups) {
    for (const section of group.sections ?? []) {
      for (const link of section.links) {
        if (isLinkActive(pathname, link)) return link.label;
      }
    }
    for (const link of group.links) {
      for (const child of link.children ?? []) {
        if (isLinkActive(pathname, child)) return child.label;
      }
      if (isLinkActive(pathname, link)) return link.label;
    }
  }
  return "메뉴";
}