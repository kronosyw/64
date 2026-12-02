"use client";

import { Button, TextInput, TextSelect } from "@/components/ui";

export type ExtraPaymentDraft = {
  id: number | string;
  payrollItemId: number;
  employeeName: string;
  label: string;
  amount: number;
};

const PRESET_LABELS = ["퇴직금", "상여금", "퇴직정산", "기타"];

export function PayrollExtraPaymentsPanel({
  items,
  rows,
  editable,
  onChange,
  onAdd,
  onRemove,
  onSave,
  saving,
}: {
  items: { id: number; employeeName: string }[];
  rows: ExtraPaymentDraft[];
  editable: boolean;
  onChange: (id: number | string, patch: Partial<Pick<ExtraPaymentDraft, "label" | "amount">>) => void;
  onAdd: (payrollItemId: number) => void;
  onRemove: (id: number | string) => void;
  onSave?: () => void;
  saving?: boolean;
}) {
  const grouped = items.filter((e) => editable || rows.some((r) => r.payrollItemId === e.id));

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        같은 직원의 급여와 별도로 퇴직금·상여 등을 넣으면 이체대장에 추가 행으로 표시됩니다.
      </p>
      <div className="overflow-x-auto rounded-panel border border-line">
        <table className="w-full min-w-[640px] text-[0.8125rem]">
          <thead className="bg-paper text-left text-muted">
            <tr>
              <th className="px-2 py-1.5">직원</th>
              <th className="px-2 py-1.5 w-36">항목</th>
              <th className="px-2 py-1.5 text-right w-32">실지급액</th>
              {editable ? <th className="px-2 py-1.5 w-24" /> : null}
            </tr>
          </thead>
          <tbody>
            {items.map((emp) => (
              <GroupRows
                key={emp.id}
                employeeName={emp.employeeName}
                payrollItemId={emp.id}
                extras={rows.filter((r) => r.payrollItemId === emp.id)}
                editable={editable}
                onChange={onChange}
                onRemove={onRemove}
                onAdd={() => onAdd(emp.id)}
              />
            ))}
            {!items.length ? (
              <tr>
                <td colSpan={editable ? 4 : 3} className="px-2 py-4 text-center text-muted">
                  직원이 없습니다.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {editable && onSave ? (
        <div className="flex justify-end">
          <Button type="button" size="sm" onClick={onSave} disabled={saving}>
            {saving ? "저장 중…" : "추가 지급 저장"}
          </Button>
        </div>
      ) : null}
      {!rows.length && grouped.length === 0 && !editable ? (
        <p className="text-sm text-muted">등록된 추가 지급이 없습니다.</p>
      ) : null}
    </div>
  );
}

function GroupRows({
  employeeName,
  payrollItemId,
  extras,
  editable,
  onChange,
  onRemove,
  onAdd,
}: {
  employeeName: string;
  payrollItemId: number;
  extras: ExtraPaymentDraft[];
  editable: boolean;
  onChange: (id: number | string, patch: Partial<Pick<ExtraPaymentDraft, "label" | "amount">>) => void;
  onRemove: (id: number | string) => void;
  onAdd: () => void;
}) {
  if (!extras.length) {
    if (!editable) return null;
    return (
      <tr className="border-t border-line">
        <td className="px-2 py-1.5 font-medium">{employeeName}</td>
        <td className="px-2 py-1.5 text-muted" colSpan={2}>
          —
        </td>
        <td className="px-2 py-1.5 text-right">
          <Button type="button" variant="link" size="sm" onClick={onAdd}>
            + 항목
          </Button>
        </td>
      </tr>
    );
  }

  return (
    <>
      {extras.map((row, idx) => (
        <tr key={String(row.id)} className="border-t border-line bg-paper/40">
          <td className="px-2 py-1.5">
            {idx === 0 ? (
              <span className="font-medium">{employeeName}</span>
            ) : (
              <span className="text-muted text-xs">↳ 추가</span>
            )}
          </td>
          <td className="px-2 py-1.5">
            {editable ? (
              <LabelEditor row={row} onChange={onChange} />
            ) : (
              <span>{row.label}</span>
            )}
          </td>
          <td className="px-2 py-1.5 text-right">
            {editable ? (
              <TextInput
                type="number"
                className="text-right font-mono text-xs py-1"
                value={row.amount}
                onChange={(e) => onChange(row.id, { amount: Math.round(Number(e.target.value) || 0) })}
              />
            ) : (
              <span className="font-mono font-semibold">{row.amount.toLocaleString()}</span>
            )}
          </td>
          {editable ? (
            <td className="px-2 py-1.5 text-right whitespace-nowrap">
              <Button type="button" variant="link" size="sm" className="text-danger" onClick={() => onRemove(row.id)}>
                삭제
              </Button>
              {idx === extras.length - 1 ? (
                <Button type="button" variant="link" size="sm" onClick={onAdd}>
                  +
                </Button>
              ) : null}
            </td>
          ) : null}
        </tr>
      ))}
    </>
  );
}

function LabelEditor({
  row,
  onChange,
}: {
  row: ExtraPaymentDraft;
  onChange: (id: number | string, patch: Partial<Pick<ExtraPaymentDraft, "label" | "amount">>) => void;
}) {
  const preset = PRESET_LABELS.includes(row.label) ? row.label : "기타";
  const custom = PRESET_LABELS.includes(row.label) ? "" : row.label;

  return (
    <div className="flex flex-col gap-1">
      <TextSelect
        className="text-xs py-1"
        value={preset}
        onChange={(e) => {
          const v = e.target.value;
          onChange(row.id, { label: v === "기타" ? custom || "기타" : v });
        }}
      >
        {PRESET_LABELS.map((l) => (
          <option key={l} value={l}>
            {l}
          </option>
        ))}
      </TextSelect>
      {preset === "기타" ? (
        <TextInput
          className="text-xs py-1"
          placeholder="항목명"
          value={custom}
          onChange={(e) => onChange(row.id, { label: e.target.value.trim() || "기타" })}
        />
      ) : null}
    </div>
  );
}