"use client";

import { useEffect, useState } from "react";
import { Badge, Message, PageHeader, Panel, TableShell } from "@/components/ui";
import { categoryLabel, payBasisLabel, payrollStatusLabel } from "@/lib/hr";

type Payslip = {
  id: number;
  year: number;
  month: number;
  branchName: string;
  status: string;
  employeeName: string;
  employeeCategory: string;
  workDays: number;
  offDays: number;
  actualHours: number | string;
  overtimeHours: number | string;
  monthlySalary: number | null;
  totalPay: number;
  incomeTax: number;
  localIncomeTax: number;
  nationalPension: number;
  healthInsurance: number;
  longTermCare: number;
  employmentIns: number;
  finalPay: number;
  payBasis: string;
};

function money(n: number) {
  return n > 0 ? `${n.toLocaleString()}원` : "-";
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="font-mono font-medium text-foreground">{value}</dd>
    </div>
  );
}

export default function MyPayrollSlipPage() {
  const [rows, setRows] = useState<Payslip[]>([]);
  const [selected, setSelected] = useState<Payslip | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/payroll/me")
      .then((r) => r.json())
      .then((data) => {
        if (data.success) {
          setRows(data.payslips);
          setSelected(data.payslips[0] ?? null);
        } else {
          setMessage(data.message || "조회 실패");
        }
      });
  }, []);

  const is4 = selected?.employeeCategory === "FULL_TIME_4INS";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="내 급여"
        description="세무 급여대장이 등록된 월만 조회됩니다. 실지급액·공제 내역을 확인하세요."
      />

      {message ? <Message tone="danger">{message}</Message> : null}

      {!rows.length ? (
        <Panel>
          <p className="text-sm text-muted">등록된 급여 명세가 없습니다.</p>
        </Panel>
      ) : (
        <>
          <TableShell>
            <table className="w-full text-sm">
              <thead className="bg-paper text-left text-muted">
                <tr>
                  <th className="px-3 py-2">기간</th>
                  <th className="px-3 py-2">지점</th>
                  <th className="px-3 py-2">상태</th>
                  <th className="px-3 py-2">실지급</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-3 py-2 font-mono">
                      {p.year}-{p.month}
                    </td>
                    <td className="px-3 py-2">{p.branchName}</td>
                    <td className="px-3 py-2">
                      <Badge tone={p.status === "PAID" ? "ink" : "gold"}>
                        {payrollStatusLabel(p.status)}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 font-mono font-medium">
                      {p.finalPay > 0 ? p.finalPay.toLocaleString() : "-"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        className="text-sm font-medium text-ink underline"
                        onClick={() => setSelected(p)}
                      >
                        상세
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>

          {selected ? (
            <Panel className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-ink">
                  {selected.year}년 {selected.month}월 · {selected.branchName}
                </h2>
                <p className="text-sm text-muted">
                  {categoryLabel(selected.employeeCategory)} · {payBasisLabel(selected.payBasis)}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                <DetailRow label="근무일" value={String(selected.workDays)} />
                <DetailRow label="휴무일" value={String(selected.offDays)} />
                <DetailRow label="실근무시간" value={String(selected.actualHours)} />
                <DetailRow label="추가근무" value={`${String(selected.overtimeHours)}시간`} />
                <DetailRow
                  label="기준급여"
                  value={selected.monthlySalary != null ? money(selected.monthlySalary) : "-"}
                />
                <DetailRow label="지급액(세전)" value={money(selected.totalPay)} />
              </dl>

              <h3 className="text-sm font-semibold text-ink">공제</h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                {!is4 ? (
                  <>
                    <DetailRow label="소득세" value={money(selected.incomeTax)} />
                    <DetailRow label="지방소득세" value={money(selected.localIncomeTax)} />
                  </>
                ) : (
                  <>
                    <DetailRow label="국민연금" value={money(selected.nationalPension)} />
                    <DetailRow label="건강보험" value={money(selected.healthInsurance)} />
                    <DetailRow label="장기요양" value={money(selected.longTermCare)} />
                    <DetailRow label="고용보험" value={money(selected.employmentIns)} />
                  </>
                )}
              </dl>

              <div className="border-t border-line pt-3">
                <dt className="text-sm text-muted">최종 지급액</dt>
                <dd className="text-xl font-bold text-ink">{money(selected.finalPay)}</dd>
              </div>
            </Panel>
          ) : null}
        </>
      )}
    </div>
  );
}