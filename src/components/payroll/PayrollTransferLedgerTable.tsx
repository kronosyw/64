"use client";

import { Badge, Button } from "@/components/ui";

export type PayrollTransferRow = {
  id: string | number;
  employeeName: string;
  /** 급여 본건 외 항목명 (퇴직금 등) */
  paymentLabel?: string | null;
  isExtra?: boolean;
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  finalPay: number;
};

export function PayrollTransferLedgerTable({
  items,
  paid,
  onMarkPaid,
  markingPaid,
}: {
  items: PayrollTransferRow[];
  paid: boolean;
  onMarkPaid?: () => void;
  markingPaid?: boolean;
}) {
  const total = items.reduce((s, r) => s + (r.finalPay || 0), 0);

  if (!items.length) {
    return <p className="text-sm text-muted">이체 대상이 없습니다.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-panel border border-line bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-paper text-left text-muted">
          <tr>
            <th className="px-3 py-2 w-12">NO</th>
            <th className="px-3 py-2">성함</th>
            <th className="px-3 py-2 w-24">구분</th>
            <th className="px-3 py-2 text-right">실지급액</th>
            <th className="px-3 py-2">은행</th>
            <th className="px-3 py-2 font-mono">계좌번호</th>
            <th className="px-3 py-2">예금주</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row, idx) => (
            <tr
              key={String(row.id)}
              className={`border-t border-line ${row.isExtra ? "bg-paper/50" : ""}`}
            >
              <td className="px-3 py-2 font-mono text-muted">{idx + 1}</td>
              <td className="px-3 py-2 font-medium">
                {row.isExtra ? (
                  <span className="text-muted text-xs">↳ {row.employeeName}</span>
                ) : (
                  row.employeeName
                )}
              </td>
              <td className="px-3 py-2 text-sm text-muted">{row.paymentLabel?.trim() || "급여"}</td>
              <td className="px-3 py-2 text-right font-mono font-semibold text-ink">
                {(row.finalPay || 0).toLocaleString()}
              </td>
              <td className="px-3 py-2">{row.bankName?.trim() || "—"}</td>
              <td className="px-3 py-2 font-mono">{row.accountNumber?.trim() || "미등록"}</td>
              <td className="px-3 py-2">{row.accountHolder?.trim() || "—"}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-line bg-paper/80 font-semibold">
          <tr>
            <td className="px-3 py-2" colSpan={3}>
              합계 ({items.length}건)
            </td>
            <td className="px-3 py-2 text-right font-mono">{total.toLocaleString()}</td>
            <td className="px-3 py-2" colSpan={3} />
          </tr>
        </tfoot>
      </table>
      {paid ? (
        <div className="flex items-center gap-2 border-t border-line px-3 py-2">
          <Badge tone="ink">지급완료</Badge>
          <span className="text-sm text-muted">이체 처리가 완료된 급여입니다.</span>
        </div>
      ) : onMarkPaid ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-3">
          <p className="text-sm text-muted">계좌이체 후 아래 버튼으로 지급완료 처리하세요.</p>
          <Button type="button" size="sm" onClick={onMarkPaid} disabled={markingPaid}>
            {markingPaid ? "처리 중…" : "지급완료 처리"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}