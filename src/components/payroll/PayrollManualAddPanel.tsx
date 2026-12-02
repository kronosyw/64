"use client";

import { useMemo, useState } from "react";
import { Button, TextInput } from "@/components/ui";
import { insuranceLabel } from "@/lib/hr";

export type PayrollPickEmployee = {
  id: number;
  name: string;
  role: string;
  roleLabel: string;
  insuranceType: "FOUR_INSURANCE" | "THREE_POINT_THREE";
  payBasis: "MONTHLY" | "HOURLY";
  status: string;
  branchLabel?: string;
};

export function PayrollManualAddPanel({
  employees,
  onLedgerEmployeeIds,
  onAdd,
  adding,
  widePick,
}: {
  employees: PayrollPickEmployee[];
  onLedgerEmployeeIds: Set<number>;
  onAdd: (employeeIds: number[]) => void;
  adding?: boolean;
  /** 최고관리자·사장: 전사 직원·사장 선택 */
  widePick?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<
    "ALL" | "FOUR_INSURANCE" | "THREE_POINT_THREE" | "OWNER"
  >("ALL");

  const available = useMemo(() => {
    return employees
      .filter((e) => e.role === "MANAGER" || e.role === "STAFF" || e.role === "PARTTIME" || e.role === "OWNER")
      .filter((e) => !onLedgerEmployeeIds.has(e.id))
      .filter((e) => {
        if (filter === "ALL") return true;
        if (filter === "OWNER") return e.role === "OWNER";
        return e.insuranceType === filter;
      })
      .filter((e) => !query.trim() || e.name.includes(query.trim()));
  }, [employees, onLedgerEmployeeIds, filter, query]);

  function toggle(id: number) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-3 text-[0.8125rem]">
      <p className="text-sm text-muted">
        스케줄에 없어도 직원·사장·3.3% 인원을 선택해 대장에 넣을 수 있습니다.
        {widePick ? " 전사 직원·사장 목록이 표시됩니다." : " 해당 지점 소속·담당 사장만 표시됩니다."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <TextInput
          className="w-40 py-1.5 text-sm"
          placeholder="이름 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="flex gap-1">
          {(
            [
              ["ALL", "전체"],
              ["FOUR_INSURANCE", "4대보험"],
              ["THREE_POINT_THREE", "3.3%"],
              ["OWNER", "사장"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`rounded-btn border px-2 py-1 text-xs ${
                filter === id ? "border-ink bg-paper text-ink" : "border-line text-muted"
              }`}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <Button
          type="button"
          size="sm"
          disabled={!picked.size || adding}
          onClick={() => {
            onAdd([...picked]);
            setPicked(new Set());
          }}
        >
          {adding ? "추가 중…" : `선택 ${picked.size}명 추가`}
        </Button>
      </div>
      <div className="max-h-48 overflow-y-auto rounded-panel border border-line">
        {available.length ? (
          <ul className="divide-y divide-line">
            {available.map((e) => (
              <li key={e.id}>
                <label className="flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-paper/60">
                  <input
                    type="checkbox"
                    checked={picked.has(e.id)}
                    onChange={() => toggle(e.id)}
                  />
                  <span className="min-w-[4rem] font-medium text-ink">{e.name}</span>
                  <span className="text-muted">{e.roleLabel}</span>
                  <span className="text-muted">
                    {e.role === "OWNER" ? "사장" : insuranceLabel(e.insuranceType)}
                    {e.insuranceType === "THREE_POINT_THREE" && e.role !== "OWNER"
                      ? ` · ${e.payBasis === "HOURLY" ? "시급" : "월급"}`
                      : ""}
                  </span>
                  {widePick && e.branchLabel ? (
                    <span className="text-xs text-muted">{e.branchLabel}</span>
                  ) : null}
                  {e.status !== "ACTIVE" ? (
                    <span className="text-xs text-gold">비활성</span>
                  ) : null}
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-4 text-center text-muted">추가할 수 있는 인원이 없습니다.</p>
        )}
      </div>
    </div>
  );
}