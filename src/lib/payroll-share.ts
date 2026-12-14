export type PayrollShareTarget = {
  id: number;
  branchId: number;
  year: number;
  month: number;
  branchName?: string;
};

export function appPublicOrigin() {
  if (typeof window !== "undefined") return window.location.origin;
  return process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "https://www.y64.xyz";
}

/** 급여대장 바로가기 URL (`/payroll?branchId=&id=`) */
export function buildPayrollLedgerUrl(target: PayrollShareTarget, origin?: string) {
  const base = origin ?? appPublicOrigin();
  const url = new URL("/payroll", base);
  url.searchParams.set("branchId", String(target.branchId));
  url.searchParams.set("id", String(target.id));
  return url.toString();
}

export function payrollShareTitle(target: Pick<PayrollShareTarget, "year" | "month" | "branchName">) {
  const period = `${target.year}년 ${target.month}월`;
  const branch = target.branchName?.trim();
  return branch ? `[잉잉관리자] ${period} 급여대장 · ${branch}` : `[잉잉관리자] ${period} 급여대장`;
}

export function payrollShareBody(target: PayrollShareTarget, origin?: string) {
  const url = buildPayrollLedgerUrl(target, origin);
  return `${payrollShareTitle(target)}\n${url}`;
}

export type KakaoShareResult = "native" | "clipboard" | "cancel";

/** 모바일 공유 시트 또는 링크+문구 클립보드 복사 (카톡에 붙여넣기) */
export async function sharePayrollViaKakao(target: PayrollShareTarget): Promise<KakaoShareResult> {
  const title = payrollShareTitle(target);
  const url = buildPayrollLedgerUrl(target);
  const text = payrollShareBody(target);

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text: title, url });
      return "native";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "cancel";
    }
  }

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return "clipboard";
  }

  throw new Error("clipboard_unavailable");
}