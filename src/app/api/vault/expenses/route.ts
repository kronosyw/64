import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureBranch, jsonError, jsonOk, requireApiVault } from "@/lib/api";
import { canViewAllVault } from "@/lib/vault";
import { isoDateOnly, parseDateOnly, parseExpenseAmount } from "@/lib/vault-expenses";

function nullableString(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  return s ? s : null;
}

function ownerScope(branchIds: number[]): Prisma.VaultExpenseWhereInput {
  return { branchId: { in: branchIds } };
}

function assertAccess(role: string, branchIds: number[], record: { branchId: number }) {
  if (canViewAllVault(role)) return;
  if (!branchIds.includes(record.branchId)) {
    throw new Response(JSON.stringify({ success: false, message: "권한이 없습니다." }), { status: 403 });
  }
}

function serialize(record: {
  id: number;
  branchId: number;
  registeredDate: Date;
  usageDate: Date;
  item: string | null;
  detail: string | null;
  amount: number;
  memo: string | null;
  createdAt: Date;
  updatedAt: Date;
  branch?: { id: number; name: string } | null;
}) {
  return {
    id: record.id,
    branchId: record.branchId,
    branchName: record.branch?.name ?? null,
    registeredDate: isoDateOnly(record.registeredDate),
    usageDate: isoDateOnly(record.usageDate),
    item: record.item,
    detail: record.detail,
    amount: record.amount,
    memo: record.memo,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

type Body = {
  id?: number;
  ids?: number[];
  branchId?: number;
  registeredDate?: string;
  usageDate?: string;
  item?: string | null;
  detail?: string | null;
  amount?: number | string;
  memo?: string | null;
};

async function parseJsonBody(req: NextRequest): Promise<Body> {
  try {
    return (await req.json()) as Body;
  } catch {
    return {};
  }
}

function usageDateFilter(from: string, to: string): Prisma.VaultExpenseWhereInput {
  const fromDate = parseDateOnly(from);
  const toDate = parseDateOnly(to);
  if (!fromDate || !toDate) return {};
  return {
    usageDate: {
      gte: fromDate,
      lte: toDate,
    },
  };
}

function resolveBranchFilter(
  all: boolean,
  branchIds: number[],
  branchIdRaw: string | null,
): Prisma.VaultExpenseWhereInput {
  if (branchIdRaw) {
    const branchId = Number(branchIdRaw);
    if (!Number.isFinite(branchId)) return {};
    if (!all) ensureBranch(branchIds, branchId);
    return { branchId };
  }
  return all ? {} : ownerScope(branchIds);
}

export async function GET(req: NextRequest) {
  try {
    const session = await requireApiVault();
    const all = canViewAllVault(session.user.role);
    const branchIds = session.user.branchIds;
    const from = req.nextUrl.searchParams.get("from")?.trim();
    const to = req.nextUrl.searchParams.get("to")?.trim();
    const branchIdRaw = req.nextUrl.searchParams.get("branchId");

    if (!all && !branchIds.length) return jsonOk({ expenses: [], branches: [], totalAmount: 0 });

    let branchFilter: Prisma.VaultExpenseWhereInput = {};
    try {
      branchFilter = resolveBranchFilter(all, branchIds, branchIdRaw);
    } catch (e) {
      if (e instanceof Response) return e;
      throw e;
    }

    const dateFilter =
      from && to ? usageDateFilter(from, to) : from ? usageDateFilter(from, from) : {};

    const expenses = await prisma.vaultExpense.findMany({
      where: { AND: [branchFilter, dateFilter].filter((x) => Object.keys(x).length) },
      include: { branch: { select: { id: true, name: true } } },
      orderBy: [{ usageDate: "desc" }, { id: "desc" }],
    });

    const totalAmount = expenses.reduce((sum, row) => sum + row.amount, 0);

    const branches = all
      ? await prisma.branch.findMany({
          where: { isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : await prisma.branch.findMany({
          where: { id: { in: branchIds }, isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        });

    return jsonOk({
      expenses: expenses.map(serialize),
      branches,
      totalAmount,
    });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError("비용 조회 실패", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireApiVault();
    const body = await parseJsonBody(req);
    const branchId = Number(body.branchId);
    if (!branchId) return jsonError("지점을 선택하세요.");

    if (canViewAllVault(session.user.role)) {
      const branch = await prisma.branch.findUnique({ where: { id: branchId } });
      if (!branch) return jsonError("지점이 없습니다.", 404);
    } else {
      ensureBranch(session.user.branchIds, branchId);
    }

    const today = isoDateOnly(new Date());
    const registeredDate = parseDateOnly(body.registeredDate) ?? parseDateOnly(today);
    const usageDate = parseDateOnly(body.usageDate) ?? registeredDate;
    if (!registeredDate || !usageDate) return jsonError("날짜 형식이 올바르지 않습니다.");

    const amount =
      typeof body.amount === "number"
        ? Math.round(body.amount)
        : parseExpenseAmount(String(body.amount ?? ""));
    if (amount === null) return jsonError("금액을 입력하세요.");

    const record = await prisma.vaultExpense.create({
      data: {
        branchId,
        registeredDate,
        usageDate,
        item: nullableString(body.item),
        detail: nullableString(body.detail),
        amount,
        memo: nullableString(body.memo),
      },
      include: { branch: { select: { id: true, name: true } } },
    });

    return jsonOk({ expense: serialize(record) }, 201);
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError(e instanceof Error ? e.message : "비용 저장 실패", 400);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireApiVault();
    const body = await parseJsonBody(req);
    const id = Number(body.id);
    if (!id) return jsonError("ID가 필요합니다.");

    const existing = await prisma.vaultExpense.findUnique({ where: { id } });
    if (!existing) return jsonError("없음", 404);
    assertAccess(session.user.role, session.user.branchIds, existing);

    let nextBranchId = existing.branchId;
    if (body.branchId != null && Number(body.branchId)) {
      nextBranchId = Number(body.branchId);
      if (canViewAllVault(session.user.role)) {
        const branch = await prisma.branch.findUnique({ where: { id: nextBranchId } });
        if (!branch) return jsonError("지점이 없습니다.", 404);
      } else {
        ensureBranch(session.user.branchIds, nextBranchId);
      }
    }

    let nextAmount = existing.amount;
    if (body.amount !== undefined) {
      const parsed =
        typeof body.amount === "number"
          ? Math.round(body.amount)
          : parseExpenseAmount(String(body.amount));
      if (parsed === null) return jsonError("금액 형식이 올바르지 않습니다.");
      nextAmount = parsed;
    }

    const registeredDate =
      body.registeredDate !== undefined
        ? parseDateOnly(body.registeredDate)
        : existing.registeredDate;
    const usageDate =
      body.usageDate !== undefined ? parseDateOnly(body.usageDate) : existing.usageDate;
    if (!registeredDate || !usageDate) return jsonError("날짜 형식이 올바르지 않습니다.");

    const record = await prisma.vaultExpense.update({
      where: { id },
      data: {
        branchId: nextBranchId,
        registeredDate,
        usageDate,
        item: body.item !== undefined ? nullableString(body.item) : existing.item,
        detail: body.detail !== undefined ? nullableString(body.detail) : existing.detail,
        amount: nextAmount,
        memo: body.memo !== undefined ? nullableString(body.memo) : existing.memo,
      },
      include: { branch: { select: { id: true, name: true } } },
    });

    return jsonOk({ expense: serialize(record) });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError(e instanceof Error ? e.message : "비용 수정 실패", 400);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await requireApiVault();
    const idsParam = req.nextUrl.searchParams.get("ids");
    const singleId = Number(req.nextUrl.searchParams.get("id"));

    const ids = idsParam
      ? idsParam
          .split(",")
          .map((v) => Number(v.trim()))
          .filter((n) => Number.isFinite(n) && n > 0)
      : singleId
        ? [singleId]
        : [];

    if (!ids.length) return jsonError("삭제할 항목이 없습니다.");

    const rows = await prisma.vaultExpense.findMany({ where: { id: { in: ids } } });
    if (rows.length !== ids.length) return jsonError("일부 항목을 찾을 수 없습니다.", 404);
    for (const row of rows) assertAccess(session.user.role, session.user.branchIds, row);

    await prisma.vaultExpense.deleteMany({ where: { id: { in: ids } } });
    return jsonOk({ deleted: ids.length });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError(e instanceof Error ? e.message : "비용 삭제 실패", 400);
  }
}