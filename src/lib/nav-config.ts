import { VAULT_NAV_ITEMS, VAULT_NAV_ROLES } from "@/lib/vault-nav";

export type NavLink = {
  href: string;
  label: string;
  roles: string[];
  exact?: boolean;
  children?: NavLink[];
};

export type NavSection = {
  id: string;
  label: string;
  links: NavLink[];
  /** false면 항상 펼침(접기 UI 없음). 기본 true */
  collapsible?: boolean;
};

export type NavGroup = {
  id: string;
  label: string;
  links: NavLink[];
  /** 관리 등 하위 섹션 (계층 표시) */
  sections?: NavSection[];
};

/** 업무 흐름 + 관리 섹션 계층 */
export const NAV_GROUPS: NavGroup[] = [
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
    id: "manage",
    label: "관리",
    links: [],
    sections: [
      {
        id: "vault",
        label: "자료실",
        collapsible: false,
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
        collapsible: false,
        links: [
          { href: "/my-branch", label: "내 지점 정보", roles: ["SUPERADMIN", "OWNER"] },
          { href: "/branches", label: "지점 관리", roles: ["SUPERADMIN", "OWNER"] },
        ],
      },
      {
        id: "account",
        label: "계정",
        links: [
          { href: "/settings", label: "비밀번호 변경", roles: ["SUPERADMIN", "OWNER", "MANAGER"] },
        ],
      },
    ],
  },
];