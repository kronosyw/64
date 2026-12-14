"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Badge,
  Button,
  Message,
  PageHeader,
  Panel,
  TableShell,
  TextInput,
  TextSelect,
} from "@/components/ui";
import { EmployeeCategory, PayrollTaxType } from "@prisma/client";
import {
  calcPayrollItem,
  calcTotalsFromPreTax,
  defaultPayBasisForCategory,
  isHourlyPayrollItem,
  payrollExtraHourlyRate,
} from "@/lib/payroll";
import { BranchSwitcher } from "@/components/ads/BranchSwitcher";
import { PayrollPrintSheet } from "@/components/payroll/PayrollPrintSheet";
import { PayrollOvertimeFormulaNote } from "@/components/payroll/PayrollOvertimeFormulaNote";
import {
  OfficialLedgerTable,
  applyOfficialPatch,
  suggestRow,
  type OfficialLedgerItem,
} from "@/components/payroll/OfficialLedgerTable";
import {
  PayrollExtraPaymentsPanel,
  type ExtraPaymentDraft,
} from "@/components/payroll/PayrollExtraPaymentsPanel";
import {
  PayrollManualAddPanel,
  type PayrollPickEmployee,
} from "@/components/payroll/PayrollManualAddPanel";
import {
  PayrollTransferLedgerTable,
  type PayrollTransferRow,
} from "@/components/payroll/PayrollTransferLedgerTable";
import type { AdsBranch } from "@/lib/ads-ui";
import {
  categoryLabel,
  filterOperationalBranches,
  maskSsn,
  payBasisLabel,
  payrollStatusLabel,
  toDateInput,
} from "@/lib/hr";
import { canPickPayrollEmployeesWide } from "@/lib/roles";
import { PayrollShareButtons } from "@/components/payroll/PayrollShareButtons";

type PayrollItem = {
  id: number;
  employeeId?: number | null;
  employeeName: string;
  employeeCategory: string;
  ssn: string | null;
  hireDate: string | null;
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  monthlySalary: number | null;
  payBasis?: "MONTHLY" | "HOURLY";
  actualHours: string | number;
  breakHours?: string | number;
  overtimeHours: string | number;
  workDays: number;
  offDays: number;
  weekMode: number;
  isFullAttendance: boolean;
  basePay: number;
  overtimePay: number;
  totalPay: number;
  taxAmount: number;
  netPay: number;
  isHired: boolean;
  isRetired: boolean;
  itemNotes: string | null;
  incomeTax?: number;
  localIncomeTax?: number;
  nationalPension?: number;
  healthInsurance?: number;
  longTermCare?: number;
  employmentIns?: number;
  finalPay?: number;
  /** 세전 수기 입력 시 자동 산출 금액 대신 유지 (클라이언트만) */
  manualTotalPay?: boolean;
  extraPayments?: Array<{
    id: number;
    payrollItemId: number;
    label: string;
    amount: number;
    sortOrder?: number;
  }>;
};
type Payroll = {
  id: number;
  year: number;
  month: number;
  status: string;
  taxType: string;
  memo: string | null;
  officialLedgerAt?: string | null;
  branch?: { id: number; name: string };
  branchId?: number;
  _count?: { items: number };
  items?: PayrollItem[];
};

function itemToOfficial(item: PayrollItem): OfficialLedgerItem {
  return {
    id: item.id,
    employeeName: item.employeeName,
    employeeCategory: item.employeeCategory,
    workDays: item.workDays,
    offDays: item.offDays,
    actualHours: item.actualHours,
    totalPay: item.totalPay,
    incomeTax: item.incomeTax ?? 0,
    localIncomeTax: item.localIncomeTax ?? 0,
    nationalPension: item.nationalPension ?? 0,
    healthInsurance: item.healthInsurance ?? 0,
    longTermCare: item.longTermCare ?? 0,
    employmentIns: item.employmentIns ?? 0,
    finalPay: item.finalPay ?? 0,
  };
}

const LEDGER_WRAP = "text-[0.9rem] leading-snug";
const LEDGER_TABLE = "payroll-ledger-table w-full min-w-[1480px] table-fixed text-[0.8125rem]";
const LEDGER_TH = "px-1.5 py-1.5 font-medium";
const LEDGER_TD = "px-1.5 py-1.5 align-top";
const LEDGER_INPUT =
  "w-full min-w-[4.5rem] font-mono text-[0.8125rem] py-1.5 px-2 box-border";
const LEDGER_INPUT_SSN = `${LEDGER_INPUT} min-w-[10.5rem]`;
const LEDGER_INPUT_SALARY = `${LEDGER_INPUT} min-w-[6rem]`;
const LEDGER_INPUT_HOURS = `${LEDGER_INPUT} min-w-[4rem]`;

function formatBreakHours(value: string | number | null | undefined) {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "0";
  return String(Math.round(n * 100) / 100);
}

/** 급여 대장 시간 입력 단위: 0.1시간 */
function roundPayrollHoursInput(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

function LedgerColGroup() {
  return (
    <colgroup>
      <col className="w-[2.5rem]" />
      <col className="w-[6.5rem]" />
      <col className="w-[11.5rem]" />
      <col className="w-[8.5rem]" />
      <col className="w-[8.5rem]" />
      <col className="w-[7.5rem]" />
      <col className="w-[7rem]" />
      <col className="w-[5.5rem]" />
      <col className="w-[5.5rem]" />
      <col className="w-[9rem]" />
    </colgroup>
  );
}

function normalizePayrollItem(raw: PayrollItem): PayrollItem {
  const payBasis =
    raw.payBasis ??
    (defaultPayBasisForCategory(raw.employeeCategory as EmployeeCategory, "MONTHLY") as
      | "MONTHLY"
      | "HOURLY");
  return {
    ...raw,
    payBasis,
    actualHours: roundPayrollHoursInput(Number(raw.actualHours)),
    breakHours: Number(raw.breakHours ?? 0),
    overtimeHours: roundPayrollHoursInput(Number(raw.overtimeHours)),
    weekMode: raw.weekMode === 6 ? 6 : 5,
  };
}

function recalcDraftItem(
  item: PayrollItem,
  taxType: "PRE_TAX" | "POST_TAX",
  year: number,
  month: number,
): PayrollItem {
  const category = item.employeeCategory as EmployeeCategory;
  const payBasis =
    category === EmployeeCategory.FULL_TIME_4INS
      ? "MONTHLY"
      : category === EmployeeCategory.DAILY
        ? "HOURLY"
        : item.payBasis ?? "MONTHLY";
  const isPartTimeHourly = isHourlyPayrollItem(category, payBasis);
  const calc = calcPayrollItem({
    category,
    monthlySalary: Number(item.monthlySalary ?? 0),
    actualHours: Number(item.actualHours),
    overtimeHours: Number(item.overtimeHours),
    workDays: item.workDays,
    weekMode: item.weekMode === 6 ? 6 : 5,
    year,
    month,
    taxType: taxType as PayrollTaxType,
    isFullAttendance: item.isFullAttendance,
    isPartTimeHourly,
  });
  return { ...item, payBasis, ...calc, manualTotalPay: false };
}

function applyManualPreTax(
  item: PayrollItem,
  totalPay: number,
  taxType: "PRE_TAX" | "POST_TAX",
): PayrollItem {
  const category = item.employeeCategory as EmployeeCategory;
  const totals = calcTotalsFromPreTax(category, totalPay, taxType as PayrollTaxType);
  return { ...item, ...totals, manualTotalPay: true };
}

const PAYROLL_AUTO_RECALC_KEYS: (keyof PayrollItem)[] = [
  "monthlySalary",
  "actualHours",
  "overtimeHours",
  "workDays",
  "offDays",
  "weekMode",
  "payBasis",
  "isFullAttendance",
];

function patchResetsManualTotal(patch: Partial<PayrollItem>) {
  return PAYROLL_AUTO_RECALC_KEYS.some((key) => patch[key] !== undefined);
}

function flattenExtraPayments(items: PayrollItem[]): ExtraPaymentDraft[] {
  return items.flatMap((i) =>
    (i.extraPayments ?? []).map((e) => ({
      id: e.id,
      payrollItemId: i.id,
      employeeName: i.employeeName,
      label: e.label,
      amount: e.amount,
    })),
  );
}

function buildTransferRows(
  items: PayrollItem[],
  official: OfficialLedgerItem[],
  extras: ExtraPaymentDraft[],
): PayrollTransferRow[] {
  const finalById = new Map(official.map((o) => [o.id, o.finalPay]));
  const extrasByItem = new Map<number, ExtraPaymentDraft[]>();
  for (const ep of extras) {
    const list = extrasByItem.get(ep.payrollItemId) ?? [];
    list.push(ep);
    extrasByItem.set(ep.payrollItemId, list);
  }

  const rows: PayrollTransferRow[] = [];
  for (const i of items) {
    rows.push({
      id: `salary-${i.id}`,
      employeeName: i.employeeName,
      paymentLabel: "급여",
      isExtra: false,
      bankName: i.bankName,
      accountNumber: i.accountNumber,
      accountHolder: i.accountHolder,
      finalPay: finalById.get(i.id) ?? i.finalPay ?? 0,
    });
    for (const ep of extrasByItem.get(i.id) ?? []) {
      rows.push({
        id: `extra-${ep.id}`,
        employeeName: i.employeeName,
        paymentLabel: ep.label,
        isExtra: true,
        bankName: i.bankName,
        accountNumber: i.accountNumber,
        accountHolder: i.accountHolder,
        finalPay: ep.amount,
      });
    }
  }
  return rows;
}

function csvEscape(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function downloadLedger(payroll: Payroll) {
  if (!payroll.items?.length) return;
  const headers = [
    "연",
    "월",
    "지점",
    "이름",
    "근무형태",
    "주민등록번호",
    "입사일",
    "은행",
    "계좌번호",
    "예금주",
    "기준급여",
    "근무일",
    "시간",
    "추가근무",
    "기본급",
    "연장",
    "총지급",
    "공제",
    "실지급",
  ];
  const rows = payroll.items.map((i) =>
    [
      payroll.year,
      payroll.month,
      payroll.branch?.name ?? "",
      i.employeeName,
      categoryLabel(i.employeeCategory),
      i.ssn ?? "",
      toDateInput(i.hireDate),
      i.bankName ?? "",
      i.accountNumber ?? "",
      i.accountHolder ?? "",
      i.monthlySalary ?? "",
      i.workDays,
      i.actualHours,
      i.overtimeHours,
      i.basePay,
      i.overtimePay,
      i.totalPay,
      i.taxAmount,
      i.netPay,
    ]
      .map(csvEscape)
      .join(","),
  );
  const bom = "\uFEFF";
  const blob = new Blob([bom + [headers.join(","), ...rows].join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `급여대장_${payroll.year}-${String(payroll.month).padStart(2, "0")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function SectionTable({
  title,
  tone,
  items,
  showDisplay,
}: {
  title: string;
  tone: string;
  items: PayrollItem[];
  showDisplay: "PRE_TAX" | "POST_TAX";
}) {
  const total = items.reduce((sum, i) => sum + (showDisplay === "PRE_TAX" ? i.totalPay : i.netPay), 0);
  return (
    <div
      className={`payroll-ledger-section overflow-hidden rounded-panel border border-line bg-card print:break-inside-avoid ${LEDGER_WRAP}`}
    >
      <div className={`border-b border-line px-3 py-2 text-[0.8125rem] font-semibold ${tone}`}>{title}</div>
      <div className="overflow-x-auto">
        <table className={LEDGER_TABLE}>
          <LedgerColGroup />
          <thead className="bg-paper text-left text-muted">
            <tr>
              <th className={LEDGER_TH}>NO</th>
              <th className={LEDGER_TH}>성함</th>
              <th className={LEDGER_TH}>주민번호</th>
              <th className={LEDGER_TH}>입사일</th>
              <th className={LEDGER_TH}>기준급여</th>
              <th className={LEDGER_TH}>근무/휴무</th>
              <th className={LEDGER_TH}>시간</th>
              <th className={LEDGER_TH}>{showDisplay === "PRE_TAX" ? "세전" : "세후"}</th>
              <th className={LEDGER_TH}>공제</th>
              <th className={`${LEDGER_TH} no-print`}>계좌</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i, idx) => (
              <tr key={i.id} className="border-t border-line">
                <td className={`${LEDGER_TD} font-mono`}>{idx + 1}</td>
                <td className={`${LEDGER_TD} font-medium`}>
                  <span className="inline-flex flex-wrap items-center gap-1">
                    {i.employeeName}
                    {i.isRetired ? (
                      <span className="no-print">
                        <Badge tone="danger">퇴사</Badge>
                      </span>
                    ) : null}
                    {i.isHired ? (
                      <span className="no-print">
                        <Badge tone="gold">입사</Badge>
                      </span>
                    ) : null}
                  </span>
                </td>
                <td className={`${LEDGER_TD} font-mono`}>{maskSsn(i.ssn)}</td>
                <td className={`${LEDGER_TD} font-mono`}>{toDateInput(i.hireDate) || "-"}</td>
                <td className={`${LEDGER_TD} font-mono`}>
                  <span className="block text-[0.65rem] text-muted">{payBasisLabel(i.payBasis)}</span>
                  {(i.monthlySalary ?? 0).toLocaleString()}
                </td>
                <td className={`${LEDGER_TD} font-mono`}>
                  <div>
                    {i.workDays}/{i.offDays}
                  </div>
                  <div className="text-muted">주 {i.weekMode === 6 ? 6 : 5}일</div>
                </td>
                <td className={`${LEDGER_TD} font-mono`}>
                  <div className="flex items-baseline gap-2">
                    <span>{String(i.actualHours)}</span>
                    <span className="text-[0.7rem] font-normal text-muted" title="스케줄 집계 휴게">
                      휴게 {formatBreakHours(i.breakHours)}
                    </span>
                  </div>
                  {Number(i.overtimeHours) > 0 ? (
                    <span className="block text-muted">추가 {String(i.overtimeHours)}</span>
                  ) : null}
                </td>
                <td className={`${LEDGER_TD} font-mono font-medium`}>
                  {(showDisplay === "PRE_TAX" ? i.totalPay : i.netPay).toLocaleString()}
                </td>
                <td className={`${LEDGER_TD} font-mono`}>{i.taxAmount.toLocaleString()}</td>
                <td className={`${LEDGER_TD} text-muted no-print`}>
                  {i.bankName || i.accountNumber
                    ? `${i.bankName ?? ""} ${i.accountNumber ?? ""}`.trim()
                    : "미등록"}
                </td>
              </tr>
            ))}
            {!items.length ? (
              <tr>
                <td colSpan={10} className="px-3 py-6 text-center text-muted">
                  해당 인원이 없습니다.
                </td>
              </tr>
            ) : null}
            {items.length ? (
              <tr className="border-t border-line bg-paper/60 font-semibold">
                <td className={LEDGER_TD} colSpan={7}>
                  합계
                </td>
                <td className={`${LEDGER_TD} font-mono`}>{total.toLocaleString()}</td>
                <td className={`${LEDGER_TD} font-mono`}>
                  {items.reduce((s, i) => s + i.taxAmount, 0).toLocaleString()}
                </td>
                <td className="no-print" />
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EditableSectionTable({
  title,
  tone,
  items,
  showDisplay,
  onChange,
  onRemove,
}: {
  title: string;
  tone: string;
  items: PayrollItem[];
  showDisplay: "PRE_TAX" | "POST_TAX";
  onChange: (id: number, patch: Partial<PayrollItem>) => void;
  onRemove?: (id: number, employeeName: string) => void;
}) {
  const total = items.reduce((sum, i) => sum + (showDisplay === "PRE_TAX" ? i.totalPay : i.netPay), 0);

  return (
    <div
      className={`payroll-ledger-section overflow-hidden rounded-panel border border-line bg-card print:break-inside-avoid ${LEDGER_WRAP}`}
    >
      <div className={`border-b border-line px-3 py-2 text-[0.8125rem] font-semibold ${tone}`}>{title}</div>
      <div className="overflow-x-auto">
        <table className={LEDGER_TABLE}>
          <LedgerColGroup />
          <thead className="bg-paper text-left text-muted">
            <tr>
              <th className={LEDGER_TH}>NO</th>
              <th className={LEDGER_TH}>성함</th>
              <th className={LEDGER_TH}>주민번호</th>
              <th className={LEDGER_TH}>입사일</th>
              <th className={LEDGER_TH}>기준급여</th>
              <th className={LEDGER_TH}>근무/휴무</th>
              <th className={LEDGER_TH}>시간</th>
              <th className={LEDGER_TH}>{showDisplay === "PRE_TAX" ? "세전" : "세후"}</th>
              <th className={LEDGER_TH}>공제</th>
              <th className={`${LEDGER_TH} no-print`}>계좌</th>
              {onRemove ? <th className={`${LEDGER_TH} no-print w-14 text-center`}>삭제</th> : null}
            </tr>
          </thead>
          <tbody>
            {items.map((i, idx) => {
              const category = i.employeeCategory as EmployeeCategory;
              const canEditPayBasis = category === EmployeeCategory.BUSINESS_INCOME_33;
              const payBasisLocked =
                category === EmployeeCategory.FULL_TIME_4INS
                  ? "MONTHLY"
                  : category === EmployeeCategory.DAILY
                    ? "HOURLY"
                    : i.payBasis ?? "MONTHLY";
              const isPartTimeHourly = isHourlyPayrollItem(category, payBasisLocked);
              const extraRate = payrollExtraHourlyRate(
                category,
                Number(i.monthlySalary ?? 0),
                i.weekMode === 6 ? 6 : 5,
                isPartTimeHourly,
              );
              const extraPayEnabled = category !== EmployeeCategory.FULL_TIME_4INS;
              return (
                <tr key={i.id} className="border-t border-line align-top">
                  <td className={`${LEDGER_TD} font-mono`}>{idx + 1}</td>
                  <td className={`${LEDGER_TD} font-medium`}>
                    <span className="inline-flex flex-wrap items-center gap-1">
                      {i.employeeName}
                      {i.isRetired ? (
                        <span className="no-print">
                          <Badge tone="danger">퇴사</Badge>
                        </span>
                      ) : null}
                      {i.isHired ? (
                        <span className="no-print">
                          <Badge tone="gold">입사</Badge>
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td className={LEDGER_TD}>
                    <TextInput
                      className={LEDGER_INPUT_SSN}
                      value={i.ssn ?? ""}
                      onChange={(e) => onChange(i.id, { ssn: e.target.value })}
                      placeholder="000000-0000000"
                    />
                  </td>
                  <td className={LEDGER_TD}>
                    <TextInput
                      type="date"
                      className={LEDGER_INPUT}
                      value={toDateInput(i.hireDate)}
                      onChange={(e) => onChange(i.id, { hireDate: e.target.value || null })}
                    />
                  </td>
                  <td className={LEDGER_TD}>
                    <div className="flex w-full min-w-0 flex-col gap-1">
                      {canEditPayBasis ? (
                        <TextSelect
                          className="w-full text-[0.8125rem] py-1.5"
                          value={payBasisLocked}
                          onChange={(e) =>
                            onChange(i.id, { payBasis: e.target.value as "MONTHLY" | "HOURLY" })
                          }
                        >
                          <option value="MONTHLY">월급</option>
                          <option value="HOURLY">시급</option>
                        </TextSelect>
                      ) : (
                        <span className="text-[0.65rem] font-medium text-muted">
                          {payBasisLabel(payBasisLocked)}
                        </span>
                      )}
                      <TextInput
                        type="number"
                        className={LEDGER_INPUT_SALARY}
                        value={i.monthlySalary ?? 0}
                        onChange={(e) => onChange(i.id, { monthlySalary: Number(e.target.value) })}
                      />
                    </div>
                  </td>
                  <td className={LEDGER_TD}>
                    <div className="flex w-full min-w-0 flex-col gap-1">
                      <div className="flex items-center gap-0.5">
                        <TextInput
                          type="number"
                          className={`${LEDGER_INPUT_HOURS} min-w-[3.25rem]`}
                          value={i.workDays}
                          onChange={(e) =>
                            onChange(i.id, { workDays: Number(e.target.value), isFullAttendance: false })
                          }
                          title="근무일"
                        />
                        <span className="text-muted">/</span>
                        <TextInput
                          type="number"
                          className={`${LEDGER_INPUT_HOURS} min-w-[3.25rem]`}
                          value={i.offDays}
                          onChange={(e) => onChange(i.id, { offDays: Number(e.target.value) })}
                          title="휴무"
                        />
                      </div>
                      <TextSelect
                        className="w-full text-[0.8125rem] py-1.5"
                        value={String(i.weekMode === 6 ? 6 : 5)}
                        onChange={(e) => onChange(i.id, { weekMode: Number(e.target.value) })}
                      >
                        <option value="5">주 5일</option>
                        <option value="6">주 6일</option>
                      </TextSelect>
                    </div>
                  </td>
                  <td className={LEDGER_TD}>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-end gap-1.5">
                        <label className="min-w-0 flex-1 text-[0.65rem] text-muted">
                          실근무
                          <TextInput
                            type="number"
                            step="0.1"
                            className={`mt-0.5 ${LEDGER_INPUT_HOURS}`}
                            value={i.actualHours}
                            onChange={(e) =>
                              onChange(i.id, {
                                actualHours: roundPayrollHoursInput(Number(e.target.value)),
                              })
                            }
                          />
                        </label>
                        <span
                          className="shrink-0 pb-1 font-mono text-[0.65rem] text-muted"
                          title="스케줄에서 집계된 월 휴게 합계 (급여 다시 만들기 시 갱신)"
                        >
                          휴게 {formatBreakHours(i.breakHours)}
                        </span>
                      </div>
                      <label className="text-[0.65rem] text-muted">
                        추가근무
                        {extraPayEnabled ? (
                          <TextInput
                            type="number"
                            step="0.1"
                            min={0}
                            className={`mt-0.5 ${LEDGER_INPUT_HOURS}`}
                            value={i.overtimeHours}
                            onChange={(e) =>
                              onChange(i.id, {
                                overtimeHours: roundPayrollHoursInput(Number(e.target.value)),
                              })
                            }
                          />
                        ) : (
                          <span className="mt-0.5 block py-1 text-[0.7rem] text-muted">—</span>
                        )}
                        {extraPayEnabled ? (
                          <span className="mt-0.5 block font-mono text-[0.6rem] text-muted">
                            ×{" "}
                            {isPartTimeHourly ? "시급" : "연장시급"}{" "}
                            {extraRate.toLocaleString()} → 추가{" "}
                            {i.overtimePay.toLocaleString()}
                          </span>
                        ) : null}
                      </label>
                    </div>
                  </td>
                  <td className={`${LEDGER_TD} font-mono font-medium`}>
                    <label className="block text-[0.65rem] font-normal text-muted">
                      세전
                      <TextInput
                        type="number"
                        className={`mt-0.5 ${LEDGER_INPUT_SALARY}`}
                        value={i.totalPay}
                        onChange={(e) =>
                          onChange(i.id, {
                            totalPay: Math.round(Number(e.target.value) || 0),
                          })
                        }
                      />
                    </label>
                    <div className="mt-1 text-[0.65rem] font-normal text-muted">
                      {showDisplay === "POST_TAX" ? (
                        <span className="block">표시(세후) {i.netPay.toLocaleString()}</span>
                      ) : null}
                      <span>
                        기본 {i.basePay.toLocaleString()}
                        {i.overtimePay > 0 ? ` · 추가 ${i.overtimePay.toLocaleString()}` : ""}
                        {i.manualTotalPay ? " · 수기" : ""}
                      </span>
                    </div>
                  </td>
                  <td className={`${LEDGER_TD} font-mono`}>{i.taxAmount.toLocaleString()}</td>
                  <td className={`${LEDGER_TD} text-muted no-print`}>
                    {i.bankName || i.accountNumber
                      ? `${i.bankName ?? ""} ${i.accountNumber ?? ""}`.trim()
                      : "미등록"}
                  </td>
                  {onRemove ? (
                    <td className={`${LEDGER_TD} no-print text-center`}>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        className="min-h-7 px-2 text-[0.65rem]"
                        onClick={() => onRemove(i.id, i.employeeName)}
                      >
                        삭제
                      </Button>
                    </td>
                  ) : null}
                </tr>
              );
            })}
            {!items.length ? (
              <tr>
                <td colSpan={onRemove ? 11 : 10} className="px-3 py-6 text-center text-muted">
                  해당 인원이 없습니다.
                </td>
              </tr>
            ) : null}
            {items.length ? (
              <tr className="border-t border-line bg-paper/60 font-semibold">
                <td className={LEDGER_TD} colSpan={7}>
                  합계
                </td>
                <td className={`${LEDGER_TD} font-mono`}>{total.toLocaleString()}</td>
                <td className={`${LEDGER_TD} font-mono`}>
                  {items.reduce((s, row) => s + row.taxAmount, 0).toLocaleString()}
                </td>
                <td className="no-print" />
                {onRemove ? <td className="no-print" /> : null}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PayrollPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const payrollIdParam = searchParams.get("id");
  const branchIdParam = searchParams.get("branchId");

  const [branches, setBranches] = useState<AdsBranch[]>([]);
  const [branchId, setBranchId] = useState<number | null>(null);
  const [list, setList] = useState<Payroll[]>([]);
  const [selected, setSelected] = useState<Payroll | null>(null);
  const [year, setYear] = useState(2026);
  const [month, setMonth] = useState(1);
  const [taxType, setTaxType] = useState<"PRE_TAX" | "POST_TAX">("PRE_TAX");
  const [message, setMessage] = useState("");
  const [draftItems, setDraftItems] = useState<PayrollItem[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [officialItems, setOfficialItems] = useState<OfficialLedgerItem[]>([]);
  const [savingOfficial, setSavingOfficial] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [extraPaymentRows, setExtraPaymentRows] = useState<ExtraPaymentDraft[]>([]);
  const [deletedExtraIds, setDeletedExtraIds] = useState<number[]>([]);
  const [savingExtras, setSavingExtras] = useState(false);
  const [branchEmployees, setBranchEmployees] = useState<PayrollPickEmployee[]>([]);
  const [addingEmployees, setAddingEmployees] = useState(false);
  const [payrollPickerRole, setPayrollPickerRole] = useState("");

  const syncPayrollUrl = useCallback(
    (next: { branchId?: number | null; payrollId?: number | null }) => {
      const params = new URLSearchParams(searchParams.toString());
      const bid = next.branchId !== undefined ? next.branchId : branchId;
      if (bid) params.set("branchId", String(bid));
      else params.delete("branchId");
      if (next.payrollId) params.set("id", String(next.payrollId));
      else if (next.payrollId === null) params.delete("id");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [branchId, pathname, router, searchParams],
  );

  async function init() {
    const now = new Date();
    setYear(now.getFullYear());
    setMonth(now.getMonth() + 1);
    const res = await fetch("/api/branches");
    const data = await res.json();
    if (data.success && data.branches.length) {
      const list = filterOperationalBranches(data.branches as AdsBranch[]).map((b) => ({
        ...b,
        code: b.code ?? undefined,
      }));
      setBranches(list);
      if (list.length) {
        const fromUrl = branchIdParam ? Number(branchIdParam) : NaN;
        const preferred =
          Number.isFinite(fromUrl) && list.some((b) => b.id === fromUrl) ? fromUrl : null;
        setBranchId((prev) => {
          if (preferred !== null) return preferred;
          return prev && list.some((b) => b.id === prev) ? prev : list[0].id;
        });
      }
    }
  }

  async function loadList(id: number) {
    const res = await fetch(`/api/payroll?branchId=${id}`);
    const data = await res.json();
    if (data.success) setList(data.payrolls);
  }

  useEffect(() => {
    init();
  }, []);

  useEffect(() => {
    if (branchId) loadList(branchId);
  }, [branchId]);

  useEffect(() => {
    const pid = payrollIdParam ? Number(payrollIdParam) : NaN;
    if (!Number.isFinite(pid) || pid <= 0 || !branchId) return;
    if (selected?.id === pid) return;
    void (async () => {
      const res = await fetch(`/api/payroll?branchId=${branchId}&id=${pid}`);
      const data = await res.json();
      if (data.success) {
        setSelected(data.payroll);
        setTaxType(data.payroll.taxType || "PRE_TAX");
      }
    })();
  }, [payrollIdParam, branchId, selected?.id]);

  useEffect(() => {
    if (!selected || selected.status !== "DRAFT") {
      setBranchEmployees([]);
      return;
    }
    const bid = selected.branch?.id ?? selected.branchId ?? branchId;
    if (!bid) return;
    (async () => {
      const res = await fetch(`/api/employees?branchId=${bid}&forPayroll=1`);
      const data = await res.json();
      if (data.success) {
        setPayrollPickerRole(data.actorRole ?? "");
        setBranchEmployees(
          data.employees.map(
            (e: PayrollPickEmployee & { branchLabel?: string }) => ({
              id: e.id,
              name: e.name,
              role: e.role,
              roleLabel: e.roleLabel,
              insuranceType: e.insuranceType,
              payBasis: e.payBasis === "HOURLY" ? "HOURLY" : "MONTHLY",
              status: e.status,
              branchLabel: e.branchLabel,
            }),
          ),
        );
      }
    })();
  }, [selected, branchId]);

  useEffect(() => {
    if (selected?.items) {
      const normalized = selected.items.map(normalizePayrollItem);
      setDraftItems(normalized);
      setOfficialItems(normalized.map(itemToOfficial));
      setExtraPaymentRows(flattenExtraPayments(normalized));
      setDeletedExtraIds([]);
    } else {
      setDraftItems(null);
      setOfficialItems([]);
      setExtraPaymentRows([]);
      setDeletedExtraIds([]);
    }
  }, [selected]);

  function patchDraftItem(id: number, patch: Partial<PayrollItem>) {
    if (!selected || !draftItems) return;
    setDraftItems((rows) => {
      if (!rows) return rows;
      return rows.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, ...patch };
        if (patch.totalPay !== undefined) {
          const auto = recalcDraftItem(next, taxType, selected.year, selected.month);
          return applyManualPreTax(auto, Number(patch.totalPay), taxType);
        }
        if (patchResetsManualTotal(patch) || !row.manualTotalPay) {
          return recalcDraftItem(next, taxType, selected.year, selected.month);
        }
        const auto = recalcDraftItem(next, taxType, selected.year, selected.month);
        const manual = applyManualPreTax(
          { ...auto, totalPay: row.totalPay },
          row.totalPay,
          taxType,
        );
        return manual;
      });
    });
  }

  function patchOfficialItem(id: number, patch: Partial<OfficialLedgerItem>) {
    setOfficialItems((rows) =>
      rows.map((row) => (row.id === id ? applyOfficialPatch(row, patch) : row)),
    );
  }

  async function saveOfficialLedger() {
    if (!selected || selected.status !== "DONE") return;
    setSavingOfficial(true);
    setMessage("");
    const res = await fetch("/api/payroll", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: selected.id,
        officialItems,
        markOfficialLedger: true,
      }),
    });
    const data = await res.json();
    setSavingOfficial(false);
    if (data.success) {
      setSelected(data.payroll);
      setMessage("세무 급여대장을 저장했습니다. 하단 급여이체대장에서 이체 후 지급완료 처리하세요.");
      if (branchId) loadList(branchId);
    } else {
      setMessage(data.message || "세무 대장 저장 실패");
    }
  }

  function patchExtraPayment(id: number | string, patch: Partial<Pick<ExtraPaymentDraft, "label" | "amount">>) {
    setExtraPaymentRows((rows) =>
      rows.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  function addExtraPayment(payrollItemId: number) {
    const source = draftItems ?? selected?.items?.map(normalizePayrollItem) ?? [];
    const emp = source.find((i) => i.id === payrollItemId);
    setExtraPaymentRows((rows) => [
      ...rows,
      {
        id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        payrollItemId,
        employeeName: emp?.employeeName ?? "",
        label: "퇴직금",
        amount: 0,
      },
    ]);
  }

  function removeExtraPayment(id: number | string) {
    if (typeof id === "number" && id > 0) {
      setDeletedExtraIds((ids) => [...ids, id]);
    }
    setExtraPaymentRows((rows) => rows.filter((row) => row.id !== id));
  }

  async function saveExtraPayments() {
    if (!selected || selected.status === "PAID") return;
    setSavingExtras(true);
    setMessage("");
    const res = await fetch("/api/payroll", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: selected.id,
        saveExtraPayments: true,
        extraPayments: extraPaymentRows.map((row) => ({
          id: typeof row.id === "number" ? row.id : undefined,
          payrollItemId: row.payrollItemId,
          label: row.label,
          amount: row.amount,
        })),
        deletedExtraIds,
      }),
    });
    const data = await res.json();
    setSavingExtras(false);
    if (data.success) {
      setSelected(data.payroll);
      setMessage("추가 지급(퇴직금 등)을 저장했습니다. 이체대장에 반영됩니다.");
      if (branchId) loadList(branchId);
    } else {
      setMessage(data.message || "추가 지급 저장 실패");
    }
  }

  async function removeDraftItem(itemId: number, employeeName: string) {
    if (!selected || selected.status !== "DRAFT") return;
    if (!confirm(`「${employeeName}」 항목을 급여대장에서 삭제할까요?`)) return;
    setMessage("");
    const res = await fetch("/api/payroll", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: selected.id, deleteItemIds: [itemId] }),
    });
    const data = await res.json();
    if (!data.success) {
      setMessage(data.message || "항목 삭제 실패");
      return;
    }
    setSelected(data.payroll);
    setMessage(`${employeeName} 항목을 삭제했습니다.`);
    if (branchId) loadList(branchId);
  }

  async function addEmployeesToPayroll(employeeIds: number[]) {
    if (!selected || selected.status !== "DRAFT" || !employeeIds.length) return;
    setAddingEmployees(true);
    setMessage("");
    const res = await fetch("/api/payroll", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: selected.id,
        taxType,
        addEmployeeIds: employeeIds,
      }),
    });
    const data = await res.json();
    setAddingEmployees(false);
    if (data.success) {
      setSelected(data.payroll);
      setMessage(`${employeeIds.length}명을 급여대장에 추가했습니다.`);
      if (branchId) loadList(branchId);
    } else {
      setMessage(data.message || "인원 추가 실패");
    }
  }

  const ledgerEmployeeIds = useMemo(() => {
    const ids = new Set<number>();
    for (const row of draftItems ?? []) {
      if (row.employeeId) ids.add(row.employeeId);
    }
    return ids;
  }, [draftItems]);

  async function saveDraftItems() {
    if (!selected || !draftItems || selected.status !== "DRAFT") return;
    setSaving(true);
    setMessage("");
    const res = await fetch("/api/payroll", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: selected.id,
        taxType,
        syncEmployees: true,
        items: draftItems.map((i) => ({
          id: i.id,
          ssn: i.ssn,
          hireDate: toDateInput(i.hireDate) || null,
          monthlySalary: i.monthlySalary,
          payBasis: i.payBasis,
          actualHours: i.actualHours,
          overtimeHours: i.overtimeHours,
          workDays: i.workDays,
          offDays: i.offDays,
          weekMode: i.weekMode,
          isFullAttendance: i.isFullAttendance,
          totalPay: i.totalPay,
          manualTotalPay: Boolean(i.manualTotalPay),
        })),
      }),
    });
    const data = await res.json();
    setSaving(false);
    if (data.success) {
      setSelected(data.payroll);
      setMessage("급여대장과 직원 정보(급여·주근무일 등)를 저장했습니다.");
      if (branchId) loadList(branchId);
    } else {
      setMessage(data.message || "저장 실패");
    }
  }

  async function createPayroll() {
    if (!branchId) return;
    setMessage("");
    const res = await fetch("/api/payroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branchId, year, month, taxType }),
    });
    const data = await res.json();
    if (data.success) {
      setSelected(data.payroll);
      setTaxType(data.payroll.taxType || "PRE_TAX");
      syncPayrollUrl({ payrollId: data.payroll.id });
      setMessage("급여대장을 생성/갱신했습니다.");
      loadList(branchId);
    } else {
      setMessage(data.message || "생성에 실패했습니다.");
    }
  }

  async function openPayroll(id: number) {
    const q = branchId ? `branchId=${branchId}&` : "";
    const res = await fetch(`/api/payroll?${q}id=${id}`);
    const data = await res.json();
    if (data.success) {
      setSelected(data.payroll);
      setTaxType(data.payroll.taxType || "PRE_TAX");
      const ledgerBranchId = data.payroll.branchId ?? data.payroll.branch?.id ?? branchId;
      if (ledgerBranchId && ledgerBranchId !== branchId) setBranchId(ledgerBranchId);
      syncPayrollUrl({ branchId: ledgerBranchId, payrollId: id });
    }
  }

  async function markPaidFromTransfer() {
    if (!selected?.officialLedgerAt) {
      setMessage("세무 급여대장을 먼저 저장하세요.");
      return;
    }
    if (selected.status === "PAID") return;
    if (!confirm("계좌이체를 확인했고 급여 지급을 완료 처리할까요?")) return;
    setMarkingPaid(true);
    setMessage("");
    await updateStatus("PAID");
    setMarkingPaid(false);
  }

  async function updateStatus(status: string) {
    if (!selected) return;
    const res = await fetch("/api/payroll", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: selected.id, status, taxType }),
    });
    const data = await res.json();
    if (data.success) {
      setSelected(data.payroll);
      if (branchId) loadList(branchId);
      setMessage(`상태를 ${payrollStatusLabel(status)}(으)로 바꿨습니다.`);
    } else {
      setMessage(data.message || "상태 변경 실패");
    }
  }

  async function removePayroll(id: number) {
    if (!confirm("이 급여대장을 삭제할까요? 항목도 함께 삭제됩니다.")) return;
    const res = await fetch(`/api/payroll?id=${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!data.success) {
      setMessage(data.message || "삭제 실패");
      return;
    }
    if (selected?.id === id) {
      setSelected(null);
      syncPayrollUrl({ payrollId: null });
    }
    if (branchId) loadList(branchId);
    setMessage("급여대장을 삭제했습니다.");
  }

  function resetPayrollPrintStyles() {
    document.body.classList.remove("payroll-printing");
    const sheet = document.querySelector<HTMLElement>(".payroll-ledger-sheet");
    if (sheet) {
      sheet.style.transform = "";
      sheet.style.width = "";
      sheet.style.margin = "";
    }
  }

  function printPayroll() {
    document.body.classList.add("payroll-printing");
    requestAnimationFrame(() => {
      const sheet = document.querySelector<HTMLElement>(".payroll-ledger-sheet");
      if (sheet) {
        const maxHeight = 1000;
        const natural = sheet.scrollHeight;
        if (natural > maxHeight) {
          const scale = maxHeight / natural;
          sheet.style.transform = `scale(${scale})`;
          sheet.style.transformOrigin = "top center";
          sheet.style.width = `${100 / scale}%`;
          sheet.style.margin = "0 auto";
        }
      }
      window.print();
    });
  }

  useEffect(() => {
    const onAfterPrint = () => resetPayrollPrintStyles();
    window.addEventListener("afterprint", onAfterPrint);
    return () => window.removeEventListener("afterprint", onAfterPrint);
  }, []);

  const isLedgerDraft = selected?.status === "DRAFT";
  const isOfficialPhase = selected?.status === "DONE" || selected?.status === "PAID";
  const officialEditable = selected?.status === "DONE";
  const displayItems = useMemo(() => {
    if (!selected?.items) return [];
    if (isLedgerDraft && draftItems) return draftItems;
    return selected.items.map(normalizePayrollItem);
  }, [selected, draftItems, isLedgerDraft]);

  const grouped = useMemo(() => {
    return {
      four: displayItems.filter((i) => i.employeeCategory === "FULL_TIME_4INS"),
      three: displayItems.filter((i) => i.employeeCategory === "BUSINESS_INCOME_33"),
      daily: displayItems.filter((i) => i.employeeCategory === "DAILY"),
    };
  }, [displayItems]);

  const showTransferLedger = Boolean(selected?.officialLedgerAt) && isOfficialPhase;
  const transferRows = useMemo(() => {
    if (!showTransferLedger || !displayItems.length) return [];
    return buildTransferRows(displayItems, officialItems, extraPaymentRows);
  }, [showTransferLedger, displayItems, officialItems, extraPaymentRows]);

  const extraEditable = Boolean(selected && selected.status !== "PAID");
  const extraPanelEmployees = useMemo(
    () => displayItems.map((i) => ({ id: i.id, employeeName: i.employeeName })),
    [displayItems],
  );

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <PageHeader
          title="급여대장"
          description="작성중 → 작성완료 → 추가 지급(퇴직금 등) → 세무 대장 저장 → 이체대장에서 지급완료."
        />

        <div className="flex flex-wrap items-center gap-2">
          <span className="shrink-0 text-sm font-medium text-muted">지점</span>
          <BranchSwitcher
            branches={branches}
            value={branchId}
            onChange={(id) => {
              setBranchId(id);
              setSelected(null);
              setMessage("");
              syncPayrollUrl({ branchId: id, payrollId: null });
            }}
          />
        </div>

        <Panel className="flex flex-wrap items-end gap-2">
          <label className="text-sm text-ink">
            연
            <TextInput
              type="number"
              className="ml-2 w-24"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            />
          </label>
          <label className="text-sm text-ink">
            월
            <TextInput
              type="number"
              className="ml-2 w-16"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
            />
          </label>
          <TextSelect
            className="w-auto"
            value={taxType}
            onChange={(e) => {
              const next = e.target.value as "PRE_TAX" | "POST_TAX";
              setTaxType(next);
              if (selected?.status === "DRAFT" && draftItems) {
                setDraftItems((rows) =>
                  rows
                    ? rows.map((row) =>
                        row.manualTotalPay
                          ? applyManualPreTax(row, row.totalPay, next)
                          : recalcDraftItem(row, next, selected.year, selected.month),
                      )
                    : rows,
                );
              }
            }}
          >
            <option value="PRE_TAX">세전</option>
            <option value="POST_TAX">세후</option>
          </TextSelect>
          <Button type="button" onClick={createPayroll}>
            생성/갱신
          </Button>
        </Panel>

        {message ? <Message tone="ok">{message}</Message> : null}

        <TableShell>
          <table className="w-full text-sm">
            <thead className="bg-paper text-left text-muted">
              <tr>
                <th className="px-3 py-2">기간</th>
                <th className="px-3 py-2">상태</th>
                <th className="px-3 py-2">인원</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className="border-t border-line">
                  <td className="px-3 py-2 font-mono">
                    {p.year}-{p.month}
                  </td>
                  <td className="px-3 py-2">{payrollStatusLabel(p.status)}</td>
                  <td className="px-3 py-2 font-mono">{p._count?.items ?? 0}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-2">
                      <Button type="button" variant="link" size="sm" onClick={() => openPayroll(p.id)}>
                        보기
                      </Button>
                      <Button type="button" variant="danger" size="sm" onClick={() => removePayroll(p.id)}>
                        삭제
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      </div>

      {selected?.items ? (
        <>
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                {selected.year}년 {selected.month}월 · {selected.branch?.name ?? ""}
              </h2>
              <p className="text-sm text-muted">
                상태 {payrollStatusLabel(selected.status)}
                {isLedgerDraft ? (
                  <span className="ml-2 text-ink">
                    · 저장 시 세전·공제 재계산 및 직원 정보(시급/월급·주5·6일)에 반영됩니다.
                  </span>
                ) : null}
              </p>
            </div>
            <div className="flex flex-wrap items-start justify-end gap-2">
              <PayrollShareButtons
                target={{
                  id: selected.id,
                  branchId: selected.branchId ?? selected.branch?.id ?? branchId ?? 0,
                  year: selected.year,
                  month: selected.month,
                  branchName: selected.branch?.name,
                }}
              />
              {isLedgerDraft ? (
                <Button type="button" size="sm" onClick={saveDraftItems} disabled={saving}>
                  {saving ? "저장 중…" : "항목 저장"}
                </Button>
              ) : null}
              <Button type="button" variant="ghost" size="sm" onClick={() => updateStatus("DRAFT")}>
                작성중
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => updateStatus("DONE")}>
                작성완료
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => downloadLedger(selected)}>
                CSV
              </Button>
              <Button type="button" size="sm" onClick={printPayroll}>
                A4 인쇄
              </Button>
              <Button type="button" variant="danger" size="sm" onClick={() => removePayroll(selected.id)}>
                삭제
              </Button>
            </div>
          </div>

          <div className="space-y-4 max-w-none print:hidden">
          {isLedgerDraft ? (
            <>
              <Panel className="no-print space-y-2">
                <h3 className="text-base font-semibold text-ink">인원 수기 추가</h3>
                <PayrollManualAddPanel
                  employees={branchEmployees}
                  onLedgerEmployeeIds={ledgerEmployeeIds}
                  onAdd={addEmployeesToPayroll}
                  adding={addingEmployees}
                  widePick={canPickPayrollEmployeesWide(payrollPickerRole)}
                />
              </Panel>
              <EditableSectionTable
                title="1. 정직원 (4대보험)"
                tone="bg-[#e8f0fe] text-ink"
                items={grouped.four}
                showDisplay={taxType}
                onChange={patchDraftItem}
                onRemove={removeDraftItem}
              />
              <EditableSectionTable
                title="2. 사업소득자 (3.3%)"
                tone="bg-[#fef9c3] text-ink"
                items={grouped.three}
                showDisplay={taxType}
                onChange={patchDraftItem}
                onRemove={removeDraftItem}
              />
              <EditableSectionTable
                title="3. 일용직"
                tone="bg-[#ffedd5] text-ink"
                items={grouped.daily}
                showDisplay={taxType}
                onChange={patchDraftItem}
                onRemove={removeDraftItem}
              />
            </>
          ) : (
            <>
              <SectionTable
                title="1. 정직원 (4대보험)"
                tone="bg-[#e8f0fe] text-ink"
                items={grouped.four}
                showDisplay={taxType}
              />
              <SectionTable
                title="2. 사업소득자 (3.3%)"
                tone="bg-[#fef9c3] text-ink"
                items={grouped.three}
                showDisplay={taxType}
              />
              <SectionTable
                title="3. 일용직"
                tone="bg-[#ffedd5] text-ink"
                items={grouped.daily}
                showDisplay={taxType}
              />
            </>
          )}
          </div>

          {selected?.items?.length ? (
            <Panel className="no-print space-y-3 print:hidden">
              <h3 className="text-base font-semibold text-ink">추가 지급 (퇴직금 등)</h3>
              <PayrollExtraPaymentsPanel
                items={extraPanelEmployees}
                rows={extraPaymentRows}
                editable={extraEditable}
                onChange={patchExtraPayment}
                onAdd={addExtraPayment}
                onRemove={removeExtraPayment}
                onSave={extraEditable ? saveExtraPayments : undefined}
                saving={savingExtras}
              />
            </Panel>
          ) : null}

          {isOfficialPhase ? (
            <Panel className="no-print space-y-3 print:hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-ink">세무사무소 급여대장</h3>
                  <p className="text-sm text-muted">
                    작성완료 후 세무 대장 금액을 입력·저장합니다. 저장 후 하단 급여이체대장에서 이체·지급완료.
                    {selected.officialLedgerAt ? (
                      <span className="ml-1 font-medium text-ink">등록 완료</span>
                    ) : (
                      <span className="ml-1 text-gold">미등록</span>
                    )}
                  </p>
                </div>
                {officialEditable ? (
                  <Button type="button" size="sm" onClick={saveOfficialLedger} disabled={savingOfficial}>
                    {savingOfficial ? "저장 중…" : "세무 대장 저장"}
                  </Button>
                ) : null}
              </div>
              <OfficialLedgerTable
                items={officialItems}
                editable={officialEditable}
                onChange={patchOfficialItem}
                onSuggestAll={
                  officialEditable
                    ? () => setOfficialItems((rows) => rows.map((row) => suggestRow(row)))
                    : undefined
                }
              />
            </Panel>
          ) : null}

          {showTransferLedger ? (
            <Panel className="no-print space-y-3 print:hidden">
              <div>
                <h3 className="text-base font-semibold text-ink">급여이체대장</h3>
                <p className="text-sm text-muted">
                  세무 대장 기준 실지급액과 등록 계좌입니다. 이체 확인 후 지급완료 처리하세요.
                </p>
              </div>
              <PayrollTransferLedgerTable
                items={transferRows}
                paid={selected.status === "PAID"}
                onMarkPaid={selected.status === "DONE" ? markPaidFromTransfer : undefined}
                markingPaid={markingPaid}
              />
            </Panel>
          ) : null}

          <PayrollOvertimeFormulaNote className="no-print print:hidden" />

          <div className="payroll-ledger-print-root hidden print:block">
            <div className="payroll-ledger-sheet">
              <PayrollPrintSheet
                branchName={selected.branch?.name ?? ""}
                month={selected.month}
                taxType={taxType}
                four={grouped.four}
                three={grouped.three}
                daily={grouped.daily}
              />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function PayrollPage() {
  return (
    <Suspense fallback={<div className="desk-page-desc p-4">급여대장 불러오는 중…</div>}>
      <PayrollPageContent />
    </Suspense>
  );
}
