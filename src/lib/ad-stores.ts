import { prisma } from "@/lib/prisma";
import { compareAdsStores } from "@/lib/ads-ui";
import type { AdStore, StoreType } from "@prisma/client";

const OWN_NAME_ALIASES: Record<string, string> = {
  송파: "육식사관학교 송파점",
  송파점: "육식사관학교 송파점",
  분당야탑: "육식사관학교 분당야탑점",
  야탑점: "육식사관학교 분당야탑점",
};

/** SKADI short own-store names → display canonical name. */
export function canonicalOwnStoreName(name: string) {
  const trimmed = String(name || "").trim();
  return OWN_NAME_ALIASES[trimmed] || trimmed;
}

export function filterAdsBranches<T extends { id: number; name: string; code?: string | null }>(branches: T[]): T[] {
  const hasSp01 = branches.some((b) => b.code === "SP01");
  const hasYt01 = branches.some((b) => b.code === "YT01");
  return branches.filter((b) => {
    if (hasSp01 && b.code !== "SP01" && /송파/.test(b.name)) return false;
    if (hasYt01 && b.code !== "YT01" && /야탑|분당/.test(b.name)) return false;
    return true;
  });
}

function pickPreferredOwnStore(stores: AdStore[]) {
  return stores.reduce((best, cur) => {
    const curCanon = canonicalOwnStoreName(cur.name);
    const bestCanon = canonicalOwnStoreName(best.name);
    if (cur.name === curCanon && best.name !== bestCanon) return cur;
    if (best.name === bestCanon && cur.name !== curCanon) return best;
    if (cur.name.length > best.name.length) return cur;
    if (best.name.length > cur.name.length) return best;
    return cur.id < best.id ? cur : best;
  });
}

/** Latest review count per store strictly before a date (Postgres DISTINCT ON). */
export async function prevReviewCountByStore(branchId: number, before: Date) {
  const rows = await prisma.$queryRaw<Array<{ store_id: number; review_count: number }>>`
    SELECT DISTINCT ON (ar.store_id) ar.store_id, ar.review_count
    FROM ad_reviews ar
    INNER JOIN ad_stores s ON s.id = ar.store_id
    WHERE s.branch_id = ${branchId}
      AND ar.review_date < ${before}
    ORDER BY ar.store_id, ar.review_date DESC
  `;
  const out: Record<string, number> = {};
  for (const row of rows) out[String(row.store_id)] = row.review_count;
  return out;
}

/** 경쟁 점포명 기준으로 어느 지점(SP01/YT01)에 둘지 추정 (마이그레이션·정리용). */
export function competitorTargetBranchCodes(storeName: string): Array<"SP01" | "YT01"> {
  const name = String(storeName || "").trim();
  const songpa = /송파/.test(name);
  const bundang = /야탑|분당|수내|정자/.test(name);
  if (bundang && !songpa) return ["YT01"];
  if (songpa && !bundang) return ["SP01"];
  return ["SP01", "YT01"];
}

function duplicateOwnGroups(ownStores: Pick<AdStore, "id" | "platformId" | "name">[]) {
  const byKey = new Map<string, number[]>();
  for (const s of ownStores) {
    const key = `${s.platformId}:${canonicalOwnStoreName(s.name)}`;
    const ids = byKey.get(key) || [];
    ids.push(s.id);
    byKey.set(key, ids);
  }
  return [...byKey.values()].filter((ids) => ids.length > 1);
}

/** Run heavy merge only when duplicate OWN rows exist for the same platform+canonical name. */
function duplicateCompetitorGroups(stores: Pick<AdStore, "id" | "platformId" | "name">[]) {
  const byKey = new Map<string, number[]>();
  for (const s of stores) {
    const key = `${s.platformId}:${String(s.name).trim()}`;
    const ids = byKey.get(key) || [];
    ids.push(s.id);
    byKey.set(key, ids);
  }
  return [...byKey.values()].filter((ids) => ids.length > 1);
}

export async function mergeDuplicateCompetitorStoresIfNeeded(branchId: number) {
  const competitors = await prisma.adStore.findMany({
    where: { branchId, storeType: "COMPETITOR" as StoreType, isActive: true },
    select: { id: true, platformId: true, name: true },
  });
  if (!duplicateCompetitorGroups(competitors).length) return;
  await mergeDuplicateCompetitorStores(branchId);
}

/** Same branch+platform+name 경쟁 점포 중복 행 병합. */
export async function mergeDuplicateCompetitorStores(branchId: number) {
  const competitors = await prisma.adStore.findMany({
    where: { branchId, storeType: "COMPETITOR" as StoreType, isActive: true },
  });
  const byKey = new Map<string, AdStore[]>();
  for (const s of competitors) {
    const key = `${s.platformId}:${String(s.name).trim()}`;
    const list = byKey.get(key) || [];
    list.push(s);
    byKey.set(key, list);
  }

  for (const dupes of byKey.values()) {
    if (dupes.length < 2) continue;
    dupes.sort((a, b) => a.id - b.id);
    const keep = dupes[0]!;

    for (const loser of dupes.slice(1)) {
      const reviews = await prisma.adReview.findMany({ where: { storeId: loser.id } });
      for (const r of reviews) {
        const existing = await prisma.adReview.findUnique({
          where: { storeId_reviewDate: { storeId: keep.id, reviewDate: r.reviewDate } },
        });
        await prisma.adReview.upsert({
          where: {
            storeId_reviewDate: { storeId: keep.id, reviewDate: r.reviewDate },
          },
          create: {
            storeId: keep.id,
            reviewDate: r.reviewDate,
            reviewCount: r.reviewCount,
            ratingAvg: r.ratingAvg,
            notes: r.notes,
          },
          update: {
            reviewCount: Math.max(existing?.reviewCount ?? 0, r.reviewCount),
            ratingAvg: r.ratingAvg ?? existing?.ratingAvg,
            notes: r.notes ?? existing?.notes,
          },
        });
      }

      const costs = await prisma.adCost.findMany({ where: { storeId: loser.id } });
      for (const c of costs) {
        const clash = await prisma.adCost.findUnique({
          where: { storeId_costDate: { storeId: keep.id, costDate: c.costDate } },
        });
        if (clash) {
          await prisma.adCost.delete({ where: { id: c.id } });
        } else {
          await prisma.adCost.update({ where: { id: c.id }, data: { storeId: keep.id } });
        }
      }

      await prisma.adStore.delete({ where: { id: loser.id } });
    }
  }
}

/** 다른 지점 전용 경쟁 점포(예: 송파점명이 분당 지점에 붙은 경우) 비활성화. */
export async function deactivateMisplacedCompetitorStores(
  branchId: number,
  branchCode: "SP01" | "YT01",
) {
  const competitors = await prisma.adStore.findMany({
    where: { branchId, storeType: "COMPETITOR" as StoreType, isActive: true },
    select: { id: true, name: true },
  });
  const toDisable = competitors.filter((s) => {
    const codes = competitorTargetBranchCodes(s.name);
    return !codes.includes(branchCode);
  });
  if (!toDisable.length) return;
  await prisma.adStore.updateMany({
    where: { id: { in: toDisable.map((s) => s.id) } },
    data: { isActive: false },
  });
}

export async function mergeDuplicateOwnStoresIfNeeded(branchId: number) {
  const ownStores = await prisma.adStore.findMany({
    where: { branchId, storeType: "OWN" as StoreType, isActive: true },
    select: { id: true, platformId: true, name: true },
  });
  if (!duplicateOwnGroups(ownStores).length) return;
  await mergeDuplicateOwnStores(branchId);
}

/** Merge duplicate OWN rows (송파·분당야탑 short names) into canonical store per platform. */
export async function mergeDuplicateOwnStores(branchId: number) {
  const ownStores = await prisma.adStore.findMany({
    where: { branchId, storeType: "OWN" as StoreType, isActive: true },
  });
  const byPlatform = new Map<number, AdStore[]>();
  for (const s of ownStores) {
    const list = byPlatform.get(s.platformId) || [];
    list.push(s);
    byPlatform.set(s.platformId, list);
  }

  for (const list of byPlatform.values()) {
    const byCanon = new Map<string, AdStore[]>();
    for (const s of list) {
      const key = canonicalOwnStoreName(s.name);
      const bucket = byCanon.get(key) || [];
      bucket.push(s);
      byCanon.set(key, bucket);
    }

    for (const [canon, dupes] of byCanon) {
      if (dupes.length < 2) {
        const only = dupes[0];
        if (only && only.name !== canon) {
          await prisma.adStore.update({ where: { id: only.id }, data: { name: canon } });
        }
        continue;
      }

      const keep = pickPreferredOwnStore(dupes);
      if (keep.name !== canon) {
        await prisma.adStore.update({ where: { id: keep.id }, data: { name: canon } });
      }

      for (const loser of dupes) {
        if (loser.id === keep.id) continue;

        const reviews = await prisma.adReview.findMany({ where: { storeId: loser.id } });
        for (const r of reviews) {
          const existing = await prisma.adReview.findUnique({
            where: { storeId_reviewDate: { storeId: keep.id, reviewDate: r.reviewDate } },
          });
          await prisma.adReview.upsert({
            where: {
              storeId_reviewDate: {
                storeId: keep.id,
                reviewDate: r.reviewDate,
              },
            },
            create: {
              storeId: keep.id,
              reviewDate: r.reviewDate,
              reviewCount: r.reviewCount,
              ratingAvg: r.ratingAvg,
              notes: r.notes,
            },
            update: {
              reviewCount: Math.max(existing?.reviewCount ?? 0, r.reviewCount),
              ratingAvg: r.ratingAvg ?? existing?.ratingAvg,
              notes: r.notes ?? existing?.notes,
            },
          });
        }

        const costs = await prisma.adCost.findMany({ where: { storeId: loser.id } });
        for (const c of costs) {
          const clash = await prisma.adCost.findUnique({
            where: { storeId_costDate: { storeId: keep.id, costDate: c.costDate } },
          });
          if (clash) {
            await prisma.adCost.delete({ where: { id: c.id } });
          } else {
            await prisma.adCost.update({ where: { id: c.id }, data: { storeId: keep.id } });
          }
        }

        await prisma.adStore.delete({ where: { id: loser.id } });
      }
    }
  }
}

/** 플랫폼·지점 내 표시·순서 변경은 sortOrder만 사용 (자사/경쟁 구분은 배지만). */
export const adStoreListOrder = [
  { sortOrder: "asc" as const },
  { name: "asc" as const },
];

function needsSortOrderNormalization(peers: Pick<AdStore, "sortOrder">[]) {
  if (peers.length < 2) return false;
  const orders = peers.map((s) => s.sortOrder);
  if (orders.every((o) => o === orders[0])) return true;
  return new Set(orders).size !== orders.length;
}

function needsPlatformReindex(peers: Pick<AdStore, "sortOrder">[]) {
  if (peers.length < 2) return false;
  if (needsSortOrderNormalization(peers)) return true;
  const hasZero = peers.some((p) => p.sortOrder === 0);
  const hasPositive = peers.some((p) => p.sortOrder > 0);
  return hasZero && hasPositive;
}

/** 플랫폼 내 점포 sortOrder 를 10,20,30… 으로 다시 부여. */
export async function reindexPlatformStoreSortOrders(branchId: number, platformId: number) {
  const peers = await prisma.adStore.findMany({
    where: { branchId, platformId, isActive: true },
    orderBy: adStoreListOrder,
  });
  if (!peers.length) return;
  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < peers.length; i++) {
      const sortOrder = (i + 1) * 10;
      await tx.$executeRaw`
        UPDATE ad_stores
        SET sort_order = ${sortOrder}, updated_at = NOW()
        WHERE id = ${peers[i]!.id} AND branch_id = ${branchId} AND platform_id = ${platformId}
      `;
    }
  });
}

export async function ensureBranchStoreSortOrders(branchId: number) {
  const rows = await prisma.adStore.findMany({
    where: { branchId, isActive: true },
    select: { platformId: true, sortOrder: true },
  });
  const byPlatform = new Map<number, number[]>();
  for (const r of rows) {
    const list = byPlatform.get(r.platformId) || [];
    list.push(r.sortOrder);
    byPlatform.set(r.platformId, list);
  }
  for (const [platformId, orders] of byPlatform) {
    const peers = orders.map((sortOrder) => ({ sortOrder }));
    if (needsPlatformReindex(peers)) {
      await reindexPlatformStoreSortOrders(branchId, platformId);
    }
  }
}

/** 지점 리뷰 로드 전 점포 목록 정리 (중복·잘못된 지점·sortOrder). */
export async function alignBranchAdStores(branchId: number, options?: { reindex?: boolean }) {
  const branch = await prisma.branch.findFirst({
    where: { id: branchId },
    select: { code: true },
  });
  await mergeDuplicateCompetitorStoresIfNeeded(branchId);
  await mergeDuplicateOwnStoresIfNeeded(branchId);
  const code = branch?.code;
  if (code === "SP01" || code === "YT01") {
    await deactivateMisplacedCompetitorStores(branchId, code);
  }
  if (options?.reindex !== false) {
    await ensureBranchStoreSortOrders(branchId);
  }
}

export async function reorderAdStoreInPlatform(
  branchId: number,
  platformId: number,
  storeId: number,
  direction: "up" | "down",
) {
  const peers = await prisma.adStore.findMany({
    where: { branchId, platformId, isActive: true },
    orderBy: adStoreListOrder,
  });
  const idx = peers.findIndex((s) => s.id === storeId);
  if (idx < 0) return false;
  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= peers.length) return false;

  const next = [...peers];
  [next[idx], next[swapIdx]] = [next[swapIdx]!, next[idx]!];
  await applyStoreOrder(
    branchId,
    platformId,
    next.map((s) => s.id),
  );
  return true;
}

/** 화면에서 확정한 점포 id 순서대로 sortOrder 를 저장 (DB·UI 불일치 방지). */
/** DB·화면과 동일한 compare 로 정렬한 뒤 한 칸 위/아래 이동. */
export async function swapAdStoreOrder(
  branchId: number,
  storeId: number,
  direction: "up" | "down",
): Promise<"ok" | "not_found" | "limit"> {
  const current = await prisma.adStore.findFirst({
    where: { id: storeId, branchId, isActive: true },
  });
  if (!current) return "not_found";

  const peers = await prisma.adStore.findMany({
    where: { branchId, platformId: current.platformId, isActive: true },
  });
  peers.sort(compareAdsStores);
  const idx = peers.findIndex((s) => s.id === storeId);
  if (idx < 0) return "not_found";
  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= peers.length) return "limit";

  const ids = peers.map((s) => s.id);
  [ids[idx], ids[swapIdx]] = [ids[swapIdx]!, ids[idx]!];
  await applyStoreOrder(branchId, current.platformId, ids);
  return "ok";
}

export async function applyStoreOrder(branchId: number, platformId: number, orderedIds: number[]) {
  const peers = await prisma.adStore.findMany({
    where: { branchId, platformId, isActive: true },
    orderBy: adStoreListOrder,
    select: { id: true },
  });
  const peerIds = peers.map((p) => p.id);
  const peerSet = new Set(peerIds);
  const seen = new Set<number>();
  const merged: number[] = [];
  for (const id of orderedIds) {
    if (!peerSet.has(id) || seen.has(id)) continue;
    merged.push(id);
    seen.add(id);
  }
  for (const id of peerIds) {
    if (!seen.has(id)) merged.push(id);
  }

  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < merged.length; i++) {
      const id = merged[i]!;
      const sortOrder = (i + 1) * 10;
      await tx.$executeRaw`
        UPDATE ad_stores
        SET sort_order = ${sortOrder}, updated_at = NOW()
        WHERE id = ${id} AND branch_id = ${branchId} AND platform_id = ${platformId}
      `;
    }
  });
}