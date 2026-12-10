"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  Badge,
  Button,
  EmptyState,
  Field,
  Message,
  Modal,
  PageHeader,
  Panel,
  TableShell,
  TextInput,
  TextSelect,
  TextTextarea,
} from "@/components/ui";
import { VaultSubnav } from "@/components/vault/VaultSubnav";
import { VAULT_NAV_ITEMS } from "@/lib/vault-nav";

const PAGE = VAULT_NAV_ITEMS.find((item) => item.href === "/vault/suppliers")!;

type Branch = { id: number; name: string };
type Supplier = {
  id: number;
  branchId: number;
  branchName: string | null;
  name: string | null;
  loginId: string | null;
  loginPassword: string | null;
  phone: string | null;
  content: string | null;
  updatedAt: string;
};
type Draft = {
  id: number | null;
  branchId: string;
  name: string;
  loginId: string;
  loginPassword: string;
  phone: string;
  content: string;
};

function displayName(s: Supplier) {
  return s.name?.trim() || "(이름 없음)";
}

export default function PurchaseSuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  function emptyDraft(branchId = ""): Draft {
    return {
      id: null,
      branchId: branchId || (branches[0] ? String(branches[0].id) : ""),
      name: "",
      loginId: "",
      loginPassword: "",
      phone: "",
      content: "",
    };
  }

  async function load(q = query) {
    const res = await fetch(`/api/vault/suppliers${q ? `?q=${encodeURIComponent(q)}` : ""}`);
    const data = await res.json();
    if (data.success) {
      setSuppliers(data.suppliers);
      if (data.branches) setBranches(data.branches);
    } else setMessage(data.message || "불러오지 못했습니다.");
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreate() {
    setMessage("");
    setDraft(emptyDraft());
  }

  function openEdit(row: Supplier) {
    setMessage("");
    setDraft({
      id: row.id,
      branchId: String(row.branchId),
      name: row.name || "",
      loginId: row.loginId || "",
      loginPassword: row.loginPassword || "",
      phone: row.phone || "",
      content: row.content || "",
    });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setLoading(true);
    const payload = {
      id: draft.id ?? undefined,
      branchId: Number(draft.branchId),
      name: draft.name,
      loginId: draft.loginId,
      loginPassword: draft.loginPassword,
      phone: draft.phone,
      content: draft.content,
    };
    const res = await fetch("/api/vault/suppliers", {
      method: draft.id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setLoading(false);
    if (!data.success) {
      setMessage(data.message || "저장 실패");
      return;
    }
    setDraft(null);
    setMessage(draft.id ? "수정했습니다." : "저장했습니다.");
    load();
  }

  async function remove(id: number) {
    if (!confirm("이 매입처를 삭제할까요?")) return;
    const res = await fetch(`/api/vault/suppliers?id=${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!data.success) {
      setMessage(data.message || "삭제 실패");
      return;
    }
    if (draft?.id === id) setDraft(null);
    setMessage("삭제했습니다.");
    load();
  }

  return (
    <div className="desk-page">
      <PageHeader
        title={PAGE.label}
        description={PAGE.description}
        actions={
          <Button type="button" onClick={openCreate} disabled={!branches.length}>
            매입처 추가
          </Button>
        }
      />

      <VaultSubnav />

      <Panel className="flex flex-wrap items-end gap-2">
        <Field label="검색" className="min-w-56 flex-1">
          <TextInput
            placeholder="이름·ID·전화·내용"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") load(query);
            }}
          />
        </Field>
        <Button type="button" variant="ghost" onClick={() => load(query)}>
          검색
        </Button>
      </Panel>

      {message ? <Message tone="ok">{message}</Message> : null}

      <TableShell>
        <table className="w-full text-sm">
          <thead className="bg-paper text-left text-muted">
            <tr>
              <th className="px-3 py-2">매입처</th>
              <th className="px-3 py-2">지점</th>
              <th className="px-3 py-2">계정 ID</th>
              <th className="px-3 py-2">전화</th>
              <th className="px-3 py-2">수정일</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {suppliers.map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="px-3 py-2 font-medium text-ink">{displayName(row)}</td>
                <td className="px-3 py-2">
                  {row.branchName ? <Badge tone="ink">{row.branchName}</Badge> : "—"}
                </td>
                <td className="px-3 py-2 font-mono text-ink/85">{row.loginId || "—"}</td>
                <td className="px-3 py-2 font-mono">{row.phone || "—"}</td>
                <td className="px-3 py-2 text-muted">
                  {String(row.updatedAt).slice(0, 16).replace("T", " ")}
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="inline-flex gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => openEdit(row)}>
                      상세
                    </Button>
                    <Button type="button" variant="danger" size="sm" onClick={() => remove(row.id)}>
                      삭제
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableShell>

      {!suppliers.length ? (
        <EmptyState>
          {branches.length
            ? "등록된 매입처가 없습니다. 매입처 추가로 계정·연락처를 남겨 보세요."
            : "배정된 지점이 없습니다. 지점 배정 후 사용할 수 있습니다."}
        </EmptyState>
      ) : null}

      {draft ? (
        <Modal
          title={draft.id ? "매입처 상세" : "매입처 추가"}
          onClose={() => setDraft(null)}
          footer={
            <>
              <Button type="submit" form="supplier-form" className="flex-1" size="lg" disabled={loading}>
                {loading ? "저장 중..." : "저장"}
              </Button>
              {draft.id ? (
                <Button type="button" variant="danger" size="lg" onClick={() => remove(draft.id!)}>
                  삭제
                </Button>
              ) : null}
            </>
          }
        >
          <form id="supplier-form" onSubmit={save} className="space-y-3">
            <Field label="공유 지점" hint="이 지점에 배정된 사장님들이 함께 봅니다.">
              <TextSelect
                value={draft.branchId}
                onChange={(e) => setDraft({ ...draft, branchId: e.target.value })}
                required
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </TextSelect>
            </Field>
            <Field label="매입처이름">
              <TextInput
                placeholder="예: OO식자재"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="계정 ID">
                <TextInput
                  placeholder="로그인 ID"
                  value={draft.loginId}
                  onChange={(e) => setDraft({ ...draft, loginId: e.target.value })}
                  autoComplete="off"
                />
              </Field>
              <Field label="계정 PW">
                <TextInput
                  type="text"
                  placeholder="비밀번호"
                  value={draft.loginPassword}
                  onChange={(e) => setDraft({ ...draft, loginPassword: e.target.value })}
                  autoComplete="off"
                />
              </Field>
            </div>
            <Field label="전화번호">
              <TextInput
                placeholder="010-0000-0000"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              />
            </Field>
            <Field label="내용" hint="주문 방법, 담당자, 메모 등">
              <TextTextarea
                className="min-h-28"
                placeholder="내용을 입력하세요"
                value={draft.content}
                onChange={(e) => setDraft({ ...draft, content: e.target.value })}
              />
            </Field>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}