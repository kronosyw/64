export const BRANCH_DOC_KINDS = {
  BUSINESS_LICENSE: "BUSINESS_LICENSE",
  LEASE_CONTRACT: "LEASE_CONTRACT",
  BANKBOOK: "BANKBOOK",
} as const;

export type BranchDocKind = (typeof BRANCH_DOC_KINDS)[keyof typeof BRANCH_DOC_KINDS];

export const BRANCH_DOC_FIELDS: Array<{ kind: BranchDocKind; label: string; hint: string }> = [
  { kind: BRANCH_DOC_KINDS.BUSINESS_LICENSE, label: "사업자사본", hint: "사업자등록증 사본 (PDF·이미지)" },
  { kind: BRANCH_DOC_KINDS.LEASE_CONTRACT, label: "부동산계약서사본", hint: "임대차·부동산 계약서 사본" },
  { kind: BRANCH_DOC_KINDS.BANKBOOK, label: "통장사본", hint: "사업용 통장 사본" },
];

export function isBranchDocKind(raw: string): raw is BranchDocKind {
  return (Object.values(BRANCH_DOC_KINDS) as string[]).includes(raw);
}