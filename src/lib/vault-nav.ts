/** 자료실 카테고리 — 사이드바·서브탭·페이지 제목 공통 */
export const VAULT_NAV_GROUP_LABEL = "자료실";

export const VAULT_NAV_ROLES = ["SUPERADMIN", "OWNER"] as const;

export type VaultNavItem = {
  href: string;
  label: string;
  exact: boolean;
  description?: string;
};

export const VAULT_NAV_ITEMS: VaultNavItem[] = [
  {
    href: "/vault",
    label: "자료실",
    exact: true,
    description: "지점 문서를 모아 둡니다. 같은 지점 사장끼리 공유됩니다.",
  },
  {
    href: "/vault/suppliers",
    label: "매입처관리",
    exact: false,
    description: "식자재·물품 매입처 계정과 연락처를 지점별로 관리합니다.",
  },
  {
    href: "/vault/expenses",
    label: "비용사용내역",
    exact: false,
    description: "입금·출금 내역을 사용일 기준으로 조회합니다.",
  },
];

export function vaultNavItemForPath(pathname: string) {
  for (const item of VAULT_NAV_ITEMS) {
    const active = item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (active) return item;
  }
  return null;
}