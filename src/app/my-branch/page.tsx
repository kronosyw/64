"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Button,
  Field,
  Message,
  PageHeader,
  Panel,
  TextInput,
} from "@/components/ui";
import { BranchSwitcher } from "@/components/ads/BranchSwitcher";
import { BRANCH_DOC_FIELDS, type BranchDocKind } from "@/lib/branch-profile";
import { formatBytes, VAULT_MAX_FILE_BYTES } from "@/lib/vault";
import type { AdsBranch } from "@/lib/ads-ui";

type BranchOption = { id: number; name: string };
type BranchDoc = {
  id: number;
  kind: string;
  fileName: string;
  mimeType: string;
  size: number;
  url: string;
};
type Profile = {
  id: number;
  name: string;
  code: string | null;
  address: string | null;
  phone: string | null;
  businessNumber: string | null;
  bankAccount: string | null;
  documents: BranchDoc[];
};

export default function MyBranchPage() {
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [branchId, setBranchId] = useState<number | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [businessNumber, setBusinessNumber] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<BranchDocKind | null>(null);

  const load = useCallback(async (bid: number) => {
    const res = await fetch(`/api/branch-profile?branchId=${bid}`);
    const data = await res.json();
    if (!data.success) {
      setMessage(data.message || "불러오지 못했습니다.");
      return;
    }
    if (data.branches?.length) setBranches(data.branches);
    if (data.profile) {
      setProfile(data.profile);
      setBusinessNumber(data.profile.businessNumber || "");
      setBankAccount(data.profile.bankAccount || "");
    }
  }, []);

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/branch-profile");
      const data = await res.json();
      if (!data.success) {
        setMessage(data.message || "불러오지 못했습니다.");
        return;
      }
      if (!data.branches?.length) return;
      setBranches(data.branches);
      const bid = data.branches[0].id;
      setBranchId(bid);
      if (data.profile) {
        setProfile(data.profile);
        setBusinessNumber(data.profile.businessNumber || "");
        setBankAccount(data.profile.bankAccount || "");
      }
    })();
  }, []);

  useEffect(() => {
    if (branchId) load(branchId);
  }, [branchId, load]);

  async function saveText(e: FormEvent) {
    e.preventDefault();
    if (!branchId) return;
    setSaving(true);
    setMessage("");
    const res = await fetch("/api/branch-profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branchId, businessNumber, bankAccount }),
    });
    const data = await res.json();
    setSaving(false);
    if (!data.success) {
      setMessage(data.message || "저장 실패");
      return;
    }
    setProfile(data.profile);
    setMessage("저장했습니다.");
  }

  async function uploadDoc(kind: BranchDocKind, file: File) {
    if (!branchId) return;
    if (file.size > VAULT_MAX_FILE_BYTES) {
      setMessage(`${file.name}은(는) ${formatBytes(VAULT_MAX_FILE_BYTES)}를 넘습니다.`);
      return;
    }
    setUploading(kind);
    setMessage("");
    const form = new FormData();
    form.set("branchId", String(branchId));
    form.set("kind", kind);
    form.append("file", file);
    const res = await fetch("/api/branch-profile", { method: "PATCH", body: form });
    const data = await res.json();
    setUploading(null);
    if (!data.success) {
      setMessage(data.message || "업로드 실패");
      return;
    }
    setProfile(data.profile);
    setMessage("파일을 저장했습니다.");
  }

  async function removeDoc(docId: number) {
    if (!confirm("이 파일을 삭제할까요?")) return;
    const res = await fetch(`/api/branch-profile?docId=${docId}`, { method: "DELETE" });
    const data = await res.json();
    if (!data.success) {
      setMessage(data.message || "삭제 실패");
      return;
    }
    setProfile(data.profile);
    setMessage("파일을 삭제했습니다.");
  }

  function docForKind(kind: BranchDocKind) {
    return profile?.documents.find((d) => d.kind === kind) ?? null;
  }

  const switcherBranches: AdsBranch[] = branches.map((b) => ({ id: b.id, name: b.name }));

  return (
    <div className="desk-page mx-auto max-w-2xl">
      <PageHeader
        title="내 지점 정보"
        description="사업자·통장 정보와 서류 사본을 지점별로 보관합니다."
        actions={
          branches.length > 1 ? (
            <BranchSwitcher
              branches={switcherBranches}
              value={branchId}
              onChange={(id) => setBranchId(id)}
            />
          ) : profile ? (
            <span className="text-sm font-medium text-ink">{profile.name}</span>
          ) : null
        }
      />

      {message ? <Message tone="ok">{message}</Message> : null}

      {!branches.length ? (
        <Panel>
          <p className="text-sm text-muted">배정된 지점이 없습니다.</p>
        </Panel>
      ) : (
        <>
          <Panel title="기본 정보">
            {profile ? (
              <dl className="mb-4 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted">지점명</dt>
                  <dd className="font-medium text-ink">{profile.name}</dd>
                </div>
                {profile.address ? (
                  <div>
                    <dt className="text-muted">주소</dt>
                    <dd className="text-ink">{profile.address}</dd>
                  </div>
                ) : null}
                {profile.phone ? (
                  <div>
                    <dt className="text-muted">전화</dt>
                    <dd className="font-mono text-ink">{profile.phone}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            <form onSubmit={saveText} className="space-y-3">
              <Field label="사업자번호">
                <TextInput
                  placeholder="000-00-00000"
                  value={businessNumber}
                  onChange={(e) => setBusinessNumber(e.target.value)}
                />
              </Field>
              <Field label="통장번호">
                <TextInput
                  placeholder="은행명 · 계좌번호"
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value)}
                />
              </Field>
              <Button type="submit" disabled={saving}>
                {saving ? "저장 중..." : "번호 저장"}
              </Button>
            </form>
          </Panel>

          <Panel title="서류 사본" description={`파일당 ${formatBytes(VAULT_MAX_FILE_BYTES)} 이하`}>
            <div className="space-y-4">
              {BRANCH_DOC_FIELDS.map((field) => {
                const doc = docForKind(field.kind);
                const busy = uploading === field.kind;
                return (
                  <div key={field.kind} className="rounded-btn border border-line bg-paper/40 p-3">
                    <Field label={field.label} hint={field.hint}>
                      {doc ? (
                        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                          <a
                            href={doc.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-ink underline-offset-2 hover:underline"
                          >
                            {doc.fileName}
                          </a>
                          <span className="text-xs text-muted">{formatBytes(doc.size)}</span>
                          <a
                            href={`${doc.url}&download=1`}
                            className="text-xs text-ink hover:underline"
                          >
                            다운로드
                          </a>
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => removeDoc(doc.id)}
                          >
                            삭제
                          </Button>
                        </div>
                      ) : (
                        <p className="mb-2 text-xs text-muted">등록된 파일 없음</p>
                      )}
                      <input
                        type="file"
                        accept="image/*,.pdf,.png,.jpg,.jpeg,.webp"
                        disabled={busy}
                        className="block w-full text-sm text-muted file:mr-3 file:rounded-btn file:border-0 file:bg-ink file:px-3 file:py-2 file:text-sm file:font-medium file:text-white"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void uploadDoc(field.kind, file);
                          e.target.value = "";
                        }}
                      />
                      {busy ? <p className="mt-1 text-xs text-muted">업로드 중...</p> : null}
                    </Field>
                  </div>
                );
              })}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}