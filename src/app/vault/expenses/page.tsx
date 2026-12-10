"use client";

import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { MonthNav } from "@/components/ads/MonthNav";
import {
  Button,
  EmptyState,
  Message,
  PageHeader,
  TableShell,
  TextInput,
  TextSelect,
} from "@/components/ui";
import { VaultSubnav } from "@/components/vault/VaultSubnav";
import { shiftYearMonth } from "@/lib/ads-ui";
import { VAULT_NAV_ITEMS } from "@/lib/vault-nav";

const PAGE = VAULT_NAV_ITEMS.find((item) => item.href === "/vault/expenses")!;
import {
  formatExpenseAmount,
  isoDateOnly,
  monthDateRange,
  parseExpenseAmount,
} from "@/lib/vault-expenses";

type Branch = { id: number; name: string };
type Expense = {
  id: number;
  branchId: number;
  branchName: string | null;
  registeredDate: string;
  usageDate: string;
  item: string | null;
  detail: string | null;
  amount: number;
  memo: string | null;
};

type QuickDraft = {
  branchId: string;
  registeredDate: string;
  usageDate: string;
  item: string;
  detail: string;
  amount: string;
  memo: string;
};

type RowDraft = {
  branchId: string;
  registeredDate: string;
  usageDate: string;
  item: string;
  detail: string;
  amount: string;
  memo: string;
};

const cellInput = "min-h-8 py-1 text-xs";
const quickInput = "min-h-8 w-full min-w-0 py-1 text-xs";
const quickDateInput = `${quickInput} w-[8.25rem] shrink-0`;

function QuickField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex shrink-0 flex-col gap-0.5">
      <span className="text-[10px] font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}

function toRowDraft(row: Expense): RowDraft {
  return {
    branchId: String(row.branchId),
    registeredDate: row.registeredDate,
    usageDate: row.usageDate,
    item: row.item || "",
    detail: row.detail || "",
    amount: String(row.amount),
    memo: row.memo || "",
  };
}

function amountTone(amount: number) {
  if (amount > 0) return "text-emerald-700";
  if (amount < 0) return "text-danger";
  return "text-muted";
}

export default function VaultExpensesPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [filterMode, setFilterMode] = useState<"month" | "range">("month");
  const [rangeFrom, setRangeFrom] = useState(isoDateOnly(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [rangeTo, setRangeTo] = useState(isoDateOnly(now));
  const [branchFilter, setBranchFilter] = useState("");

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [totalAmount, setTotalAmount] = useState(0);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [rowDrafts, setRowDrafts] = useState<Record<number, RowDraft>>({});
  const [savingId, setSavingId] = useState<number | null>(null);

  const today = isoDateOnly(new Date());
  const [quick, setQuick] = useState<QuickDraft>({
    branchId: "",
    registeredDate: today,
    usageDate: today,
    item: "",
    detail: "",
    amount: "",
    memo: "",
  });

  const period = useMemo(() => {
    if (filterMode === "month") return monthDateRange(year, month);
    return { from: rangeFrom, to: rangeTo };
  }, [filterMode, year, month, rangeFrom, rangeTo]);

  const showBranchCol = branches.length > 1;

  const load = useCallback(async () => {
    const params = new URLSearchParams({ from: period.from, to: period.to });
    if (branchFilter) params.set("branchId", branchFilter);
    const res = await fetch(`/api/vault/expenses?${params}`);
    const data = await res.json();
    if (!data.success) {
      setMessage(data.message || "불러오지 못했습니다.");
      return;
    }
    setExpenses(data.expenses);
    setTotalAmount(data.totalAmount ?? 0);
    if (data.branches) {
      setBranches(data.branches);
      setQuick((prev) => ({
        ...prev,
        branchId: prev.branchId || (data.branches[0] ? String(data.branches[0].id) : ""),
      }));
    }
    const drafts: Record<number, RowDraft> = {};
    for (const row of data.expenses as Expense[]) drafts[row.id] = toRowDraft(row);
    setRowDrafts(drafts);
    setSelected([]);
  }, [period.from, period.to, branchFilter]);

  useEffect(() => {
    load();
  }, [load]);

  async function addQuick(e: FormEvent) {
    e.preventDefault();
    const amount = parseExpenseAmount(quick.amount);
    if (amount === null) {
      setMessage("금액을 입력하세요. 출금은 −, 입금은 + 숫자로 입력합니다.");
      return;
    }
    setLoading(true);
    const res = await fetch("/api/vault/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        branchId: Number(quick.branchId),
        registeredDate: quick.registeredDate,
        usageDate: quick.usageDate,
        item: quick.item,
        detail: quick.detail,
        amount,
        memo: quick.memo,
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (!data.success) {
      setMessage(data.message || "저장 실패");
      return;
    }
    setQuick((prev) => ({
      ...prev,
      item: "",
      detail: "",
      amount: "",
      memo: "",
    }));
    setMessage("추가했습니다.");
    load();
  }

  async function saveRow(id: number) {
    const draft = rowDrafts[id];
    const original = expenses.find((r) => r.id === id);
    if (!draft || !original) return;

    const amount = parseExpenseAmount(draft.amount);
    if (amount === null) {
      setMessage("금액 형식이 올바르지 않습니다.");
      setRowDrafts((prev) => ({ ...prev, [id]: toRowDraft(original) }));
      return;
    }

    const unchanged =
      draft.branchId === String(original.branchId) &&
      draft.registeredDate === original.registeredDate &&
      draft.usageDate === original.usageDate &&
      (draft.item || "") === (original.item || "") &&
      (draft.detail || "") === (original.detail || "") &&
      amount === original.amount &&
      (draft.memo || "") === (original.memo || "");
    if (unchanged) return;

    setSavingId(id);
    const res = await fetch("/api/vault/expenses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        branchId: Number(draft.branchId),
        registeredDate: draft.registeredDate,
        usageDate: draft.usageDate,
        item: draft.item,
        detail: draft.detail,
        amount,
        memo: draft.memo,
      }),
    });
    const data = await res.json();
    setSavingId(null);
    if (!data.success) {
      setMessage(data.message || "수정 실패");
      setRowDrafts((prev) => ({ ...prev, [id]: toRowDraft(original) }));
      return;
    }
    load();
  }

  function patchRowDraft(id: number, patch: Partial<RowDraft>) {
    setRowDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }

  function toggleSelect(id: number) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleSelectAll() {
    if (selected.length === expenses.length) setSelected([]);
    else setSelected(expenses.map((e) => e.id));
  }

  async function removeSelected() {
    if (!selected.length) return;
    if (!confirm(`선택한 ${selected.length}건을 삭제할까요?`)) return;
    const res = await fetch(`/api/vault/expenses?ids=${selected.join(",")}`, { method: "DELETE" });
    const data = await res.json();
    if (!data.success) {
      setMessage(data.message || "삭제 실패");
      return;
    }
    setMessage("삭제했습니다.");
    load();
  }

  function flipQuickAmount() {
    const n = parseExpenseAmount(quick.amount);
    if (n === null) return;
    setQuick({ ...quick, amount: String(-n) });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={PAGE.label}
        description={`${PAGE.description} 리스트에서 바로 수정할 수 있습니다.`}
        actions={
          <Button type="button" variant="danger" size="sm" disabled={!selected.length} onClick={removeSelected}>
            선택 삭제 ({selected.length})
          </Button>
        }
      />

      <VaultSubnav />

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-panel border border-line bg-card px-2.5 py-2 text-xs">
        <div className="flex rounded-[0.4rem] border border-line p-px">
          <button
            type="button"
            className={`rounded-[0.35rem] px-2 py-1 font-medium ${filterMode === "month" ? "bg-ink text-white" : "text-muted"}`}
            onClick={() => setFilterMode("month")}
          >
            월별
          </button>
          <button
            type="button"
            className={`rounded-[0.35rem] px-2 py-1 font-medium ${filterMode === "range" ? "bg-ink text-white" : "text-muted"}`}
            onClick={() => setFilterMode("range")}
          >
            기간
          </button>
        </div>

        {filterMode === "month" ? (
          <MonthNav
            year={year}
            month={month}
            onPrev={() => {
              const next = shiftYearMonth(year, month, -1);
              setYear(next.year);
              setMonth(next.month);
            }}
            onNext={() => {
              const next = shiftYearMonth(year, month, 1);
              setYear(next.year);
              setMonth(next.month);
            }}
          />
        ) : (
          <div className="flex items-center gap-1">
            <TextInput
              type="date"
              className="min-h-8 w-[8.5rem] py-1 text-xs"
              value={rangeFrom}
              onChange={(e) => setRangeFrom(e.target.value)}
              aria-label="시작일"
            />
            <span className="text-muted">~</span>
            <TextInput
              type="date"
              className="min-h-8 w-[8.5rem] py-1 text-xs"
              value={rangeTo}
              onChange={(e) => setRangeTo(e.target.value)}
              aria-label="종료일"
            />
          </div>
        )}

        {branches.length > 1 ? (
          <TextSelect
            className="min-h-8 w-auto max-w-[9rem] py-1 text-xs"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            aria-label="지점 필터"
          >
            <option value="">전체 지점</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </TextSelect>
        ) : null}

        <span className="ml-auto tabular-nums text-muted">
          {expenses.length}건
          <span className="mx-1 text-line">·</span>
          <span className={`font-semibold ${amountTone(totalAmount)}`}>합계 {formatExpenseAmount(totalAmount)}원</span>
        </span>
      </div>

      {message ? <Message tone="ok">{message}</Message> : null}

      <section className="overflow-x-auto rounded-panel border border-gold/35 bg-gold/10 px-2 py-2 shadow-[0_1px_0_rgba(12,35,64,0.04)]">
        <form
          id="expense-quick-add"
          onSubmit={addQuick}
          className="flex min-w-[52rem] flex-nowrap items-end gap-2"
        >
          <QuickField label="등록일">
            <TextInput
              type="date"
              className={quickDateInput}
              value={quick.registeredDate}
              onChange={(e) => setQuick({ ...quick, registeredDate: e.target.value })}
              aria-label="등록일"
            />
          </QuickField>
          <QuickField label="사용일">
            <TextInput
              type="date"
              className={quickDateInput}
              value={quick.usageDate}
              onChange={(e) => setQuick({ ...quick, usageDate: e.target.value })}
              aria-label="사용일"
            />
          </QuickField>
          {showBranchCol ? (
            <QuickField label="지점">
              <TextSelect
                className={`${quickInput} w-[7.5rem]`}
                value={quick.branchId}
                onChange={(e) => setQuick({ ...quick, branchId: e.target.value })}
                required
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </TextSelect>
            </QuickField>
          ) : null}
          <QuickField label="항목">
            <TextInput
              className={`${quickInput} w-[5.5rem]`}
              placeholder="항목"
              value={quick.item}
              onChange={(e) => setQuick({ ...quick, item: e.target.value })}
            />
          </QuickField>
          <QuickField label="내역">
            <TextInput
              className={`${quickInput} w-[7rem]`}
              placeholder="내역"
              value={quick.detail}
              onChange={(e) => setQuick({ ...quick, detail: e.target.value })}
            />
          </QuickField>
          <QuickField label="금액">
            <div className="flex w-[6.5rem] items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-8 shrink-0 px-1.5 text-xs"
                onClick={flipQuickAmount}
                title="입금·출금 부호 반전"
              >
                ±
              </Button>
              <TextInput
                className={`${quickInput} tabular-nums`}
                placeholder="금액"
                value={quick.amount}
                onChange={(e) => setQuick({ ...quick, amount: e.target.value })}
                inputMode="numeric"
              />
            </div>
          </QuickField>
          <QuickField label="비고">
            <TextInput
              className={`${quickInput} w-[5.5rem]`}
              placeholder="비고"
              value={quick.memo}
              onChange={(e) => setQuick({ ...quick, memo: e.target.value })}
            />
          </QuickField>
          <Button type="submit" size="sm" className="mb-px shrink-0" disabled={loading || !quick.branchId}>
            추가
          </Button>
        </form>
      </section>

      <TableShell>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="bg-paper text-left text-xs text-muted">
              <tr>
                <th className="w-10 px-2 py-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-ink"
                    checked={expenses.length > 0 && selected.length === expenses.length}
                    onChange={toggleSelectAll}
                    aria-label="전체 선택"
                  />
                </th>
                <th className="px-2 py-2 whitespace-nowrap">등록일</th>
                <th className="px-2 py-2 whitespace-nowrap">사용일</th>
                {showBranchCol ? <th className="px-2 py-2">지점</th> : null}
                <th className="px-2 py-2">항목</th>
                <th className="px-2 py-2 min-w-[8rem]">내역</th>
                <th className="px-2 py-2 w-28">금액</th>
                <th className="px-2 py-2 min-w-[6rem]">비고</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((row) => {
                const draft = rowDrafts[row.id] ?? toRowDraft(row);
                const busy = savingId === row.id;
                return (
                  <tr key={row.id} className={`border-t border-line ${selected.includes(row.id) ? "bg-gold/5" : ""}`}>
                    <td className="px-2 py-1.5">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-ink"
                        checked={selected.includes(row.id)}
                        onChange={() => toggleSelect(row.id)}
                      />
                    </td>
                    <td className="px-1 py-1">
                      <TextInput
                        type="date"
                        className={`${cellInput} w-[7.5rem]`}
                        value={draft.registeredDate}
                        disabled={busy}
                        onChange={(e) => patchRowDraft(row.id, { registeredDate: e.target.value })}
                        onBlur={() => saveRow(row.id)}
                      />
                    </td>
                    <td className="px-1 py-1">
                      <TextInput
                        type="date"
                        className={`${cellInput} w-[7.5rem]`}
                        value={draft.usageDate}
                        disabled={busy}
                        onChange={(e) => patchRowDraft(row.id, { usageDate: e.target.value })}
                        onBlur={() => saveRow(row.id)}
                      />
                    </td>
                    {showBranchCol ? (
                      <td className="px-1 py-1">
                        <TextSelect
                          className={`${cellInput} w-24 max-w-[7rem]`}
                          value={draft.branchId}
                          disabled={busy}
                          onChange={(e) => patchRowDraft(row.id, { branchId: e.target.value })}
                          onBlur={() => saveRow(row.id)}
                        >
                          {branches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </TextSelect>
                      </td>
                    ) : null}
                    <td className="px-1 py-1">
                      <TextInput
                        className={cellInput}
                        value={draft.item}
                        disabled={busy}
                        onChange={(e) => patchRowDraft(row.id, { item: e.target.value })}
                        onBlur={() => saveRow(row.id)}
                      />
                    </td>
                    <td className="px-1 py-1">
                      <TextInput
                        className={cellInput}
                        value={draft.detail}
                        disabled={busy}
                        onChange={(e) => patchRowDraft(row.id, { detail: e.target.value })}
                        onBlur={() => saveRow(row.id)}
                      />
                    </td>
                    <td className="px-1 py-1">
                      <TextInput
                        className={`${cellInput} tabular-nums ${amountTone(parseExpenseAmount(draft.amount) ?? 0)}`}
                        value={draft.amount}
                        disabled={busy}
                        onChange={(e) => patchRowDraft(row.id, { amount: e.target.value })}
                        onBlur={() => saveRow(row.id)}
                        inputMode="numeric"
                      />
                    </td>
                    <td className="px-1 py-1">
                      <TextInput
                        className={cellInput}
                        value={draft.memo}
                        disabled={busy}
                        onChange={(e) => patchRowDraft(row.id, { memo: e.target.value })}
                        onBlur={() => saveRow(row.id)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </TableShell>

      {!expenses.length ? (
        <EmptyState>표시할 내역이 없습니다. 위 입력줄에서 추가하세요.</EmptyState>
      ) : null}

    </div>
  );
}