"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { AdsChipGroup } from "@/components/ads/AdsChipGroup";
import { AdsStatCards } from "@/components/ads/AdsStatCards";
import { AdsSubnav } from "@/components/ads/AdsSubnav";
import { BranchSwitcher } from "@/components/ads/BranchSwitcher";
import { MonthNav } from "@/components/ads/MonthNav";
import {
  Button,
  EmptyState,
  Field,
  Message,
  Modal,
  TextInput,
  TextSelect,
} from "@/components/ui";
import { filterAdsBranches } from "@/lib/ad-stores";
import { isOwnerLevel } from "@/lib/roles";
import {
  AdsBranch,
  AdsPlatform,
  AdsStore,
  compareAdsStores,
  dateKey,
  daysInMonth,
  formatNum,
  shiftYearMonth,
  weekdayOf,
  weekendDayClass,
} from "@/lib/ads-ui";

type Review = { id: number; storeId: number; reviewDate: string; reviewCount: number };

export default function AdsReviewsPage() {
  const now = new Date();
  const { data: authSession, status: authStatus } = useSession();
  const canManageStores =
    authStatus === "authenticated" && isOwnerLevel(authSession?.user?.role ?? "");
  const [branches, setBranches] = useState<AdsBranch[]>([]);
  const [branchId, setBranchId] = useState<number | null>(null);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [platforms, setPlatforms] = useState<AdsPlatform[]>([]);
  const [stores, setStores] = useState<AdsStore[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [prevByStore, setPrevByStore] = useState<Record<string, number>>({});
  const [platformFilter, setPlatformFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [showStoreManage, setShowStoreManage] = useState(false);
  const [reorderBusyId, setReorderBusyId] = useState<number | null>(null);
  const [storeManageMessage, setStoreManageMessage] = useState("");
  const [storeManageMessageTone, setStoreManageMessageTone] = useState<"muted" | "danger" | "ok">("muted");
  const [showPlatform, setShowPlatform] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [storeForm, setStoreForm] = useState({ name: "", platformId: "", storeType: "OWN" });
  const [platformForm, setPlatformForm] = useState({ name: "", code: "", colorCode: "#3B82F6" });
  const [bulkDate, setBulkDate] = useState(now.toISOString().slice(0, 10));
  const [bulkRows, setBulkRows] = useState<Record<number, string>>({});
  const reviewsLoadVersion = useRef(0);

  const monthDays = daysInMonth(year, month);

  const dayList = useMemo(() => {
    const all = Array.from({ length: monthDays }, (_, i) => i + 1);
    if (!startDate && !endDate) return all;
    return all.filter((d) => {
      const key = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (startDate && key < startDate) return false;
      if (endDate && key > endDate) return false;
      return true;
    });
  }, [monthDays, year, month, startDate, endDate]);

  async function loadMeta() {
    const [bRes, pRes] = await Promise.all([fetch("/api/branches"), fetch("/api/ads?type=platforms")]);
    const bData = await bRes.json();
    const pData = await pRes.json();
    if (bData.success && bData.branches?.length) {
      const list = filterAdsBranches(bData.branches as AdsBranch[]);
      setBranches(list);
      setBranchId((prev) => (prev != null && list.some((b) => b.id === prev) ? prev : list[0]?.id ?? null));
    }
    if (pData.success) {
      setPlatforms(pData.platforms || []);
      if (pData.platforms?.[0]) {
        setStoreForm((f) => ({ ...f, platformId: f.platformId || String(pData.platforms[0].id) }));
      }
    }
  }

  async function loadReviews(id: number, y: number, m: number) {
    const token = ++reviewsLoadVersion.current;
    setLoading(true);
    try {
      const res = await fetch(`/api/ads?type=reviews&branchId=${id}&year=${y}&month=${m}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (token !== reviewsLoadVersion.current) return;
      if (!data.success) {
        setMessage(data.message || "불러오기 실패");
        return;
      }
      setStores(data.stores || []);
      setReviews(data.reviews || []);
      setPrevByStore(data.prevByStore || {});
      const rows: Record<number, string> = {};
      for (const s of data.stores || []) rows[s.id] = "";
      setBulkRows(rows);
    } finally {
      if (token === reviewsLoadVersion.current) setLoading(false);
    }
  }

  useEffect(() => {
    loadMeta();
  }, []);

  useEffect(() => {
    if (branchId) loadReviews(branchId, year, month);
  }, [branchId, year, month]);

  function setManageMsg(text: string, tone: "muted" | "danger" | "ok" = "muted") {
    setStoreManageMessage(text);
    setStoreManageMessageTone(tone);
    setMessage(text);
  }

  const reviewMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of reviews) map.set(`${r.storeId}:${dateKey(r.reviewDate)}`, r.reviewCount);
    return map;
  }, [reviews]);

  const filteredStores = useMemo(() => {
    return stores
      .filter((s) => {
        if (platformFilter !== "all" && String(s.platformId) !== platformFilter) return false;
        if (typeFilter !== "all" && s.storeType !== typeFilter) return false;
        return true;
      })
      .sort(compareAdsStores);
  }, [stores, platformFilter, typeFilter]);

  const byPlatform = useMemo(() => {
    const groups = new Map<number, AdsStore[]>();
    for (const s of filteredStores) {
      const list = groups.get(s.platformId) || [];
      list.push(s);
      groups.set(s.platformId, list);
    }
    for (const [pid, list] of groups) {
      list.sort(compareAdsStores);
      groups.set(pid, list);
    }
    return groups;
  }, [filteredStores]);

  const activeBranchName = useMemo(
    () => branches.find((b) => b.id === branchId)?.name ?? "",
    [branches, branchId],
  );

  const summary = useMemo(() => {
    const own = stores.filter((s) => s.storeType === "OWN");
    let ownGrowth = 0;
    for (const s of own) {
      const counts: number[] = [];
      for (const d of dayList) {
        const key = `${s.id}:${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        if (reviewMap.has(key)) counts.push(reviewMap.get(key)!);
      }
      if (counts.length) ownGrowth += Math.max(...counts) - Math.min(...counts);
    }
    return {
      storeCount: stores.length,
      ownCount: own.length,
      ownGrowth,
      ownAvg: own.length ? Math.round((ownGrowth / own.length) * 10) / 10 : 0,
    };
  }, [stores, reviewMap, dayList, year, month]);

  function priorReviewCount(storeId: number, day: number): number | undefined {
    for (let d = day - 1; d >= 1; d--) {
      const key = `${storeId}:${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const value = reviewMap.get(key);
      if (value != null) return value;
    }
    const fromPrevMonth = prevByStore[String(storeId)];
    return fromPrevMonth != null ? fromPrevMonth : undefined;
  }

  function cell(storeId: number, day: number) {
    const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const count = reviewMap.get(`${storeId}:${date}`);
    const prev = priorReviewCount(storeId, day);
    const delta = count != null && prev != null ? count - prev : null;
    return { count, delta };
  }

  function resetFilters() {
    setPlatformFilter("all");
    setTypeFilter("all");
    setStartDate("");
    setEndDate("");
  }

  async function saveStore(e: FormEvent) {
    e.preventDefault();
    if (!branchId || !canManageStores) return;
    const res = await fetch("/api/ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "store",
        branchId,
        name: storeForm.name,
        platformId: Number(storeForm.platformId),
        storeType: storeForm.storeType,
      }),
    });
    const data = await res.json();
    setMessage(data.success ? "점포를 저장했습니다." : data.message || "실패");
    if (data.success) {
      setStoreForm((f) => ({ ...f, name: "" }));
      loadReviews(branchId, year, month);
    }
  }

  async function deleteStore(store: AdsStore) {
    if (!branchId || !canManageStores) return;
    if (!window.confirm(`"${store.name}" 점포를 삭제할까요?`)) return;
    const res = await fetch(`/api/ads?type=store&id=${store.id}`, { method: "DELETE" });
    const data = await res.json();
    setMessage(data.success ? "점포를 삭제했습니다." : data.message || "삭제 실패");
    if (data.success) loadReviews(branchId, year, month);
  }

  async function savePlatform(e: FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "platform", ...platformForm }),
    });
    const data = await res.json();
    setMessage(data.success ? "플랫폼을 저장했습니다." : data.message || "실패");
    if (data.success) {
      setShowPlatform(false);
      setPlatformForm({ name: "", code: "", colorCode: "#3B82F6" });
      loadMeta();
    }
  }

  function applyStoresReorder(platformId: number, orderedIds: number[]) {
    const rank = new Map(orderedIds.map((id, i) => [id, (i + 1) * 10]));
    setStores((prev) =>
      [...prev]
        .map((s) =>
          Number(s.platformId) === Number(platformId) && rank.has(s.id)
            ? { ...s, sortOrder: rank.get(s.id)! }
            : s,
        )
        .sort((a, b) => {
          if (a.platformId !== b.platformId) return a.platformId - b.platformId;
          return compareAdsStores(a, b);
        }),
    );
  }

  async function reorderStore(
    storeId: number,
    platformId: number,
    direction: "up" | "down",
    list: AdsStore[],
  ) {
    if (!branchId) {
      setManageMsg("지점을 선택해 주세요.", "danger");
      return;
    }
    if (authStatus === "loading") {
      setManageMsg("로그인 정보 확인 중입니다. 잠시 후 다시 눌러 주세요.", "muted");
      return;
    }
    if (authStatus === "authenticated" && !canManageStores) {
      setManageMsg("사장·최고관리자만 점포 순서를 변경할 수 있습니다.", "danger");
      return;
    }
    const sorted = [...list].sort(compareAdsStores);
    const idx = sorted.findIndex((s) => s.id === storeId);
    if (idx < 0) {
      setManageMsg("점포를 찾을 수 없습니다. 모달을 닫았다가 다시 열어 주세요.", "danger");
      return;
    }
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) {
      setManageMsg("더 이상 위·아래로 이동할 수 없습니다.", "muted");
      return;
    }
    const next = [...sorted];
    [next[idx], next[swapIdx]] = [next[swapIdx]!, next[idx]!];
    const orderedIds = next.map((s) => s.id);
    applyStoresReorder(platformId, orderedIds);

    setReorderBusyId(storeId);
    setManageMsg("순서 저장 중…", "muted");
    try {
      const res = await fetch("/api/ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        credentials: "same-origin",
        body: JSON.stringify({
          action: "set_store_order",
          branchId,
          platformId: Number(platformId),
          orderedIds,
        }),
      });
      let data: {
        success?: boolean;
        message?: string;
        stores?: AdsStore[];
        moved?: boolean;
        platformOrder?: Array<{ id: number; name: string; sortOrder: number }>;
      };
      try {
        data = await res.json();
      } catch {
        setManageMsg(`서버 응답 오류 (${res.status}). 새로고침 후 다시 시도해 주세요.`, "danger");
        if (branchId) void loadReviews(branchId, year, month);
        return;
      }
      if (!res.ok || !data.success) {
        setManageMsg(data.message || `순서 변경 실패 (${res.status})`, "danger");
        if (branchId) void loadReviews(branchId, year, month);
        return;
      }
      reviewsLoadVersion.current += 1;
      if (data.stores?.length) setStores(data.stores);
      const platformOrder = data.platformOrder as Array<{ sortOrder: number }> | undefined;
      const distinctOrders = new Set(platformOrder?.map((s) => s.sortOrder) ?? []);
      if (platformOrder?.length && distinctOrders.size < 2 && [...distinctOrders][0] === 0) {
        setManageMsg(
          "순서 저장 API는 성공했지만 DB sort_order 가 갱신되지 않았습니다. 잠시 후 다시 시도하거나 관리자에게 알려주세요.",
          "danger",
        );
        return;
      }
      setManageMsg("점포 순서를 변경했습니다.", "ok");
    } catch (err) {
      setManageMsg(err instanceof Error ? err.message : "네트워크 오류로 순서 변경에 실패했습니다.", "danger");
      if (branchId) void loadReviews(branchId, year, month);
    } finally {
      setReorderBusyId(null);
    }
  }

  async function saveBulk(e: FormEvent) {
    e.preventDefault();
    if (!branchId) return;
    const rows = Object.entries(bulkRows)
      .filter(([, v]) => v !== "")
      .map(([storeId, reviewCount]) => ({ storeId: Number(storeId), reviewCount }));
    const res = await fetch("/api/ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "bulk_reviews", branchId, reviewDate: bulkDate, rows }),
    });
    const data = await res.json();
    setMessage(data.success ? `${data.saved}건 저장` : data.message || "실패");
    if (data.success) {
      setShowBulk(false);
      loadReviews(branchId, year, month);
    }
  }

  const bulkStores = useMemo(() => {
    return filteredStores.length ? filteredStores : stores;
  }, [filteredStores, stores]);

  const storesByPlatform = useMemo(() => {
    const groups = new Map<number, AdsStore[]>();
    for (const s of stores) {
      const list = groups.get(s.platformId) || [];
      list.push(s);
      groups.set(s.platformId, list);
    }
    for (const [pid, list] of groups) {
      list.sort(compareAdsStores);
      groups.set(pid, list);
    }
    return groups;
  }, [stores]);

  return (
    <div className="space-y-4">
      <section className="desk-panel overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span
                aria-hidden
                className="inline-flex h-9 w-9 items-center justify-center rounded-btn bg-gold/25 text-lg text-ink"
              >
                ★
              </span>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-ink">리뷰분석</h1>
                <p className="mt-0.5 text-sm text-muted">자사·경쟁사 일별 리뷰수와 증감을 비교합니다.</p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <BranchSwitcher branches={branches} value={branchId} onChange={setBranchId} />
            <MonthNav
              year={year}
              month={month}
              onPrev={() => {
                const n = shiftYearMonth(year, month, -1);
                setYear(n.year);
                setMonth(n.month);
              }}
              onNext={() => {
                const n = shiftYearMonth(year, month, 1);
                setYear(n.year);
                setMonth(n.month);
              }}
            />
          </div>
        </div>

        <div className="border-b border-line bg-paper/55 px-4 py-3">
          <AdsSubnav />
        </div>

        <div className="flex flex-wrap items-end gap-4 border-b border-line bg-paper/35 px-4 py-3">
          <AdsChipGroup
            label="플랫폼"
            value={platformFilter}
            onChange={setPlatformFilter}
            options={[
              { id: "all", label: "전체" },
              ...platforms.map((p) => ({ id: String(p.id), label: p.name })),
            ]}
          />
          <AdsChipGroup
            label="점포유형"
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { id: "all", label: "전체" },
              { id: "OWN", label: "자사" },
              { id: "COMPETITOR", label: "경쟁사" },
            ]}
          />
          <div className="flex flex-wrap items-end gap-2">
            <Field label="기간(선택)">
              <div className="flex items-center gap-1.5">
                <TextInput
                  type="date"
                  className="w-auto min-w-[9.5rem]"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
                <span className="text-muted">~</span>
                <TextInput
                  type="date"
                  className="w-auto min-w-[9.5rem]"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </Field>
            <Button type="button" variant="soft" size="sm" className="mb-0.5" onClick={resetFilters}>
              초기화
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Button type="button" variant="gold" size="lg" onClick={() => setShowBulk(true)}>
            리뷰수 입력
          </Button>
          <div className="flex flex-wrap gap-2">
            {canManageStores ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowStoreManage(true)}>
                점포 관리
              </Button>
            ) : (
              <span className="self-center text-xs text-muted">점포 등록·순서 변경은 사장만 가능합니다.</span>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowPlatform(true)}>
              플랫폼추가
            </Button>
          </div>
        </div>
      </section>

      {message ? <Message tone="ok">{message}</Message> : null}
      {loading ? <p className="text-sm text-muted">불러오는 중…</p> : null}

      <AdsStatCards
        items={[
          { label: "등록 점포", value: formatNum(summary.storeCount) },
          { label: "자사 점포", value: formatNum(summary.ownCount) },
          { label: "자사 월 리뷰 증가", value: formatNum(summary.ownGrowth) },
          { label: "자사 평균 증가", value: formatNum(summary.ownAvg) },
        ]}
      />

      {!loading && stores.length === 0 ? (
        <EmptyState>
          <p className="mb-3">등록된 점포가 없습니다.</p>
          {canManageStores ? (
            <Button type="button" onClick={() => setShowStoreManage(true)}>
              점포 관리
            </Button>
          ) : null}
        </EmptyState>
      ) : null}

      {[...byPlatform.entries()].map(([platformId, list]) => {
        const platform = platforms.find((p) => p.id === platformId) || list[0]?.platform;
        const accent = platform?.colorCode || "#1a56db";
        return (
          <section key={platformId} className="desk-panel overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: accent }} />
              <h2 className="font-semibold text-ink">{platform?.name || `플랫폼 ${platformId}`}</h2>
              <span className="text-xs text-muted">{list.length}개 점포</span>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="sticky left-0 z-10 bg-card px-3 py-2.5 text-left font-medium shadow-[2px_0_0_rgba(12,35,64,0.06)]">
                      점포
                    </th>
                    {dayList.map((d) => {
                      const wd = weekdayOf(year, month, d);
                      return (
                        <th
                          key={d}
                          className={`min-w-[2.1rem] px-1 py-2 text-center font-medium ${weekendDayClass(wd)}`}
                        >
                          {d}
                        </th>
                      );
                    })}
                    <th className="px-2 py-2 font-medium">증감</th>
                    <th className="px-2 py-2 font-medium">평균</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((store) => {
                    const counts: number[] = [];
                    const cells = dayList.map((d) => {
                      const { count, delta } = cell(store.id, d);
                      if (count != null) counts.push(count);
                      return { d, count, delta };
                    });
                    const monthDelta = counts.length ? Math.max(...counts) - Math.min(...counts) : 0;
                    const avg = counts.length
                      ? Math.round(counts.reduce((a, b) => a + b, 0) / counts.length)
                      : 0;
                    const rowBg = store.storeType === "OWN" ? "bg-sky-50/55" : "bg-card";
                    return (
                      <tr key={store.id} className={`border-b border-line/70 ${rowBg}`}>
                        <td
                          className={`sticky left-0 z-10 px-3 py-1.5 font-medium whitespace-nowrap shadow-[2px_0_0_rgba(12,35,64,0.06)] ${rowBg}`}
                        >
                          <span className="truncate" title={store.name}>
                            {store.name}
                          </span>
                          <span
                            className={`ml-1.5 inline-flex rounded-full px-1.5 py-0.5 text-[10px] ${
                              store.storeType === "OWN"
                                ? "bg-ink/10 text-ink"
                                : "bg-line/80 text-muted"
                            }`}
                          >
                            {store.storeType === "OWN" ? "자사" : "경쟁"}
                          </span>
                        </td>
                        {cells.map(({ d, count, delta }) => {
                          const wd = weekdayOf(year, month, d);
                          return (
                            <td
                              key={d}
                              className={`px-1 py-1 text-center tabular-nums ${weekendDayClass(wd)}`}
                            >
                              {count != null ? formatNum(count) : (
                                <span className="text-muted/70">-</span>
                              )}
                              {delta != null && delta !== 0 ? (
                                <div
                                  className={`text-[10px] font-medium ${
                                    delta > 0 ? "text-emerald-600" : "text-red-600"
                                  }`}
                                >
                                  {delta > 0 ? `+${delta}` : delta}
                                </div>
                              ) : null}
                            </td>
                          );
                        })}
                        <td className="px-2 py-1 text-center font-semibold tabular-nums text-ink">
                          {formatNum(monthDelta)}
                        </td>
                        <td className="px-2 py-1 text-center tabular-nums">{formatNum(avg)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {showStoreManage ? (
        <Modal
          title="점포 관리"
          onClose={() => {
            setShowStoreManage(false);
            setStoreManageMessage("");
          }}
          footer={
            <Button type="button" variant="ghost" size="lg" className="w-full" onClick={() => setShowStoreManage(false)}>
              닫기
            </Button>
          }
        >
          {storeManageMessage ? (
            <Message tone={storeManageMessageTone === "ok" ? "ok" : storeManageMessageTone}>
              {storeManageMessage}
            </Message>
          ) : null}
          <p className="text-sm text-muted">
            현재 지점: <span className="font-medium text-foreground">{activeBranchName || "—"}</span>
            <span className="ml-1">(이 지점에만 등록·정렬됩니다)</span>
          </p>
          <div className="max-h-[min(60vh,28rem)] space-y-4 overflow-y-auto pr-1">
            {[...storesByPlatform.entries()].length === 0 ? (
              <p className="text-sm text-muted">등록된 점포가 없습니다. 아래에서 추가하세요.</p>
            ) : (
              [...storesByPlatform.entries()].map(([platformId, list]) => {
                const platform = platforms.find((p) => p.id === platformId);
                return (
                  <div key={platformId} className="rounded-btn border border-line bg-paper/40">
                    <div className="flex items-center gap-2 border-b border-line px-3 py-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: platform?.colorCode || "#1a56db" }}
                      />
                      <span className="text-sm font-semibold text-foreground">{platform?.name || "플랫폼"}</span>
                    </div>
                    <ul className="divide-y divide-line/80">
                      {list.map((store, rowIdx) => (
                        <li key={store.id} className="flex items-center gap-2 px-3 py-2">
                          <div className="flex shrink-0 flex-col gap-0.5">
                            <button
                              type="button"
                              disabled={rowIdx === 0 || reorderBusyId === store.id}
                              aria-label="위로"
                              onClick={() => reorderStore(store.id, platformId, "up", list)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-line bg-card text-[10px] text-muted hover:bg-paper disabled:opacity-30"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              disabled={rowIdx === list.length - 1 || reorderBusyId === store.id}
                              aria-label="아래로"
                              onClick={() => reorderStore(store.id, platformId, "down", list)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-line bg-card text-[10px] text-muted hover:bg-paper disabled:opacity-30"
                            >
                              ▼
                            </button>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium" title={store.name}>
                              {store.name}
                            </p>
                            <p className="text-xs text-muted">{store.storeType === "OWN" ? "자사" : "경쟁사"}</p>
                          </div>
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => deleteStore(store)}
                          >
                            삭제
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })
            )}
          </div>

          <p className="mt-4 text-sm font-medium text-foreground">점포 추가</p>
          <form id="ads-store-form" onSubmit={saveStore} className="mt-2 space-y-3 rounded-btn border border-line bg-card p-3">
            <Field label="점포명">
              <TextInput
                value={storeForm.name}
                onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })}
                required
              />
            </Field>
            <Field label="플랫폼">
              <TextSelect
                value={storeForm.platformId}
                onChange={(e) => setStoreForm({ ...storeForm, platformId: e.target.value })}
                required
              >
                {platforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </TextSelect>
            </Field>
            <AdsChipGroup
              label="유형"
              value={storeForm.storeType}
              onChange={(id) => setStoreForm({ ...storeForm, storeType: id })}
              options={[
                { id: "OWN", label: "자사" },
                { id: "COMPETITOR", label: "경쟁사" },
              ]}
            />
            <Button type="submit" className="w-full">
              추가
            </Button>
          </form>
        </Modal>
      ) : null}

      {showPlatform ? (
        <Modal
          title="플랫폼 추가"
          onClose={() => setShowPlatform(false)}
          footer={
            <>
              <Button type="submit" form="ads-platform-form" className="flex-1" size="lg">
                저장
              </Button>
              <Button type="button" variant="ghost" size="lg" onClick={() => setShowPlatform(false)}>
                취소
              </Button>
            </>
          }
        >
          <form id="ads-platform-form" onSubmit={savePlatform} className="space-y-3">
            <Field label="이름">
              <TextInput
                value={platformForm.name}
                onChange={(e) => setPlatformForm({ ...platformForm, name: e.target.value })}
                required
              />
            </Field>
            <Field label="코드 (영문)">
              <TextInput
                value={platformForm.code}
                onChange={(e) => setPlatformForm({ ...platformForm, code: e.target.value })}
                required
              />
            </Field>
            <Field label="색상">
              <TextInput
                type="color"
                value={platformForm.colorCode}
                onChange={(e) => setPlatformForm({ ...platformForm, colorCode: e.target.value })}
              />
            </Field>
          </form>
        </Modal>
      ) : null}

      {showBulk ? (
        <Modal
          title="리뷰수 입력"
          onClose={() => setShowBulk(false)}
          footer={
            <>
              <Button type="submit" form="ads-bulk-form" className="flex-1" size="lg">
                저장
              </Button>
              <Button type="button" variant="ghost" size="lg" onClick={() => setShowBulk(false)}>
                취소
              </Button>
            </>
          }
        >
          <form id="ads-bulk-form" onSubmit={saveBulk} className="space-y-3">
            <Field label="날짜">
              <TextInput
                type="date"
                value={bulkDate}
                onChange={(e) => setBulkDate(e.target.value)}
                required
              />
            </Field>
            <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
              {bulkStores.map((s) => (
                <Field key={s.id} label={`${s.name} (${s.platform?.name || s.platformId})`}>
                  <TextInput
                    type="number"
                    value={bulkRows[s.id] || ""}
                    onChange={(e) => setBulkRows({ ...bulkRows, [s.id]: e.target.value })}
                    placeholder="리뷰수"
                  />
                </Field>
              ))}
            </div>
            <p className="text-xs text-muted">빈 칸은 저장하지 않습니다.</p>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
