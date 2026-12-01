"use client";

import { EmployeeCategory } from "@prisma/client";
import { Button, TextInput } from "@/components/ui";
import { calcFinalPayFromGross, suggestOfficialDeductions } from "@/lib/payroll-official";

export type OfficialLedgerItem = {
  id: number;
  employeeName: string;
  employeeCategory: string;
  workDays: number;
  offDays: number;
  actualHours: number | string;
  totalPay: number;
  incomeTax: number;
  localIncomeTax: number;
  nationalPension: number;
  healthInsurance: number;
  longTermCare: number;
  employmentIns: number;
  finalPay: number;
};

const numInput = "w-full min-w-[4.5rem] font-mono text-xs py-1.5 px-2";

export function OfficialLedgerTable({
  items,
  editable,
  onChange,
  onSuggestAll,
}: {
  items: OfficialLedgerItem[];
  editable: boolean;
  onChange: (id: number, patch: Partial<OfficialLedgerItem>) => void;
  onSuggestAll?: () => void;
}) {
  if (!items.length) {
    return <p className="text-sm text-muted">대상 직원이 없습니다.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-panel border border-line bg-card">
      {editable && onSuggestAll ? (
        <div className="flex justify-end border-b border-line px-3 py-2">
          <Button type="button" variant="ghost" size="sm" onClick={onSuggestAll}>
            세무 항목 자동 채움(참고)
          </Button>
        </div>
      ) : null}
      <table className="w-full min-w-[960px] text-xs">
        <thead className="bg-paper text-left text-muted">
          <tr>
            <th className="px-2 py-2">성함</th>
            <th className="px-2 py-2">근무</th>
            <th className="px-2 py-2">휴무</th>
            <th className="px-2 py-2">시간</th>
            <th className="px-2 py-2">지급액</th>
            <th className="px-2 py-2">소득세</th>
            <th className="px-2 py-2">지방소득세</th>
            <th className="px-2 py-2">국민연금</th>
            <th className="px-2 py-2">건강보험</th>
            <th className="px-2 py-2">장기요양</th>
            <th className="px-2 py-2">고용보험</th>
            <th className="px-2 py-2">실지급액</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => {
            const is4 = row.employeeCategory === EmployeeCategory.FULL_TIME_4INS;
            const cell = (field: keyof OfficialLedgerItem, disabled = false) =>
              editable ? (
                <TextInput
                  type="number"
                  className={numInput}
                  disabled={disabled}
                  value={row[field] as number}
                  onChange={(e) => onChange(row.id, { [field]: Number(e.target.value) } as Partial<OfficialLedgerItem>)}
                />
              ) : (
                <span className="font-mono">{(row[field] as number).toLocaleString()}</span>
              );

            return (
              <tr key={row.id} className="border-t border-line align-top">
                <td className="px-2 py-2 font-medium">{row.employeeName}</td>
                <td className="px-2 py-2 font-mono text-center">{row.workDays}</td>
                <td className="px-2 py-2 font-mono text-center">{row.offDays}</td>
                <td className="px-2 py-2 font-mono text-center">{String(row.actualHours)}</td>
                <td className="px-2 py-2 font-mono text-right">{row.totalPay.toLocaleString()}</td>
                <td className="px-2 py-2">{cell("incomeTax", is4)}</td>
                <td className="px-2 py-2">{cell("localIncomeTax", is4)}</td>
                <td className="px-2 py-2">{cell("nationalPension", !is4)}</td>
                <td className="px-2 py-2">{cell("healthInsurance", !is4)}</td>
                <td className="px-2 py-2">{cell("longTermCare", !is4)}</td>
                <td className="px-2 py-2">{cell("employmentIns", !is4)}</td>
                <td className="px-2 py-2 font-mono font-semibold text-ink">
                  {editable ? (
                    <TextInput
                      type="number"
                      className={numInput}
                      value={row.finalPay}
                      onChange={(e) => onChange(row.id, { finalPay: Number(e.target.value) })}
                    />
                  ) : (
                    row.finalPay.toLocaleString()
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function applyOfficialPatch(
  row: OfficialLedgerItem,
  patch: Partial<OfficialLedgerItem>,
): OfficialLedgerItem {
  const next = { ...row, ...patch };
  const shouldRecalcFinal =
    patch.incomeTax !== undefined ||
    patch.localIncomeTax !== undefined ||
    patch.nationalPension !== undefined ||
    patch.healthInsurance !== undefined ||
    patch.longTermCare !== undefined ||
    patch.employmentIns !== undefined;
  if (shouldRecalcFinal && patch.finalPay === undefined) {
    next.finalPay = calcFinalPayFromGross(next.totalPay, next);
  }
  return next;
}

export function suggestRow(row: OfficialLedgerItem): OfficialLedgerItem {
  const suggested = suggestOfficialDeductions(row.employeeCategory, row.totalPay);
  return {
    ...row,
    ...suggested,
  };
}