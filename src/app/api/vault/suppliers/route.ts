import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureBranch, jsonError, jsonOk, requireApiVault } from "@/lib/api";
import { canViewAllVault } from "@/lib/vault";

function nullableString(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  return s ? s : null;
}

function ownerScope(branchIds: number[]): Prisma.PurchaseSupplierWhereInput {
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
  name: string | null;
  loginId: string | null;
  loginPassword: string | null;
  phone: string | null;
  content: string | null;
  createdAt: Date;
  updatedAt: Date;
  branch?: { id: number; name: string } | null;
}) {
  return {
    id: record.id,
    branchId: record.branchId,
    branchName: record.branch?.name ?? null,
    name: record.name,
    loginId: record.loginId,
    loginPassword: record.loginPassword,
    phone: record.phone,
    content: record.content,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

type Body = {
  id?: number;
  branchId?: number;
  name?: string | null;
  loginId?: string | null;
  loginPassword?: string | null;
  phone?: string | null;
  content?: string | null;
};

async function parseJsonBody(req: NextRequest): Promise<Body> {
  try {
    return (await req.json()) as Body;
  } catch {
    return {};
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await requireApiVault();
    const id = req.nextUrl.searchParams.get("id");
    const q = req.nextUrl.searchParams.get("q")?.trim();
    const all = canViewAllVault(session.user.role);
    const branchIds = session.user.branchIds;

    if (!all && !branchIds.length) return jsonOk({ suppliers: [], branches: [] });

    const scope = all ? {} : ownerScope(branchIds);
    const search: Prisma.PurchaseSupplierWhereInput | undefined = q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { loginId: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
            { content: { contains: q, mode: "insensitive" } },
          ],
        }
      : undefined;

    if (id) {
      const record = await prisma.purchaseSupplier.findUnique({
        where: { id: Number(id) },
        include: { branch: { select: { id: true, name: true } } },
      });
      if (!record) return jsonError("없음", 404);
      assertAccess(session.user.role, branchIds, record);
      return jsonOk({ supplier: serialize(record) });
    }

    const suppliers = await prisma.purchaseSupplier.findMany({
      where: { AND: [scope, search].filter(Boolean) as Prisma.PurchaseSupplierWhereInput[] },
      include: { branch: { select: { id: true, name: true } } },
      orderBy: { updatedAt: "desc" },
    });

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

    return jsonOk({ suppliers: suppliers.map(serialize), branches });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError("매입처 조회 실패", 500);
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

    const record = await prisma.purchaseSupplier.create({
      data: {
        branchId,
        name: nullableString(body.name),
        loginId: nullableString(body.loginId),
        loginPassword: nullableString(body.loginPassword),
        phone: nullableString(body.phone),
        content: nullableString(body.content),
      },
      include: { branch: { select: { id: true, name: true } } },
    });

    return jsonOk({ supplier: serialize(record) }, 201);
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError(e instanceof Error ? e.message : "매입처 저장 실패", 400);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireApiVault();
    const body = await parseJsonBody(req);
    const id = Number(body.id);
    if (!id) return jsonError("ID가 필요합니다.");

    const existing = await prisma.purchaseSupplier.findUnique({ where: { id } });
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

    const record = await prisma.purchaseSupplier.update({
      where: { id },
      data: {
        branchId: nextBranchId,
        name: body.name !== undefined ? nullableString(body.name) : existing.name,
        loginId: body.loginId !== undefined ? nullableString(body.loginId) : existing.loginId,
        loginPassword:
          body.loginPassword !== undefined ? nullableString(body.loginPassword) : existing.loginPassword,
        phone: body.phone !== undefined ? nullableString(body.phone) : existing.phone,
        content: body.content !== undefined ? nullableString(body.content) : existing.content,
      },
      include: { branch: { select: { id: true, name: true } } },
    });

    return jsonOk({ supplier: serialize(record) });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError(e instanceof Error ? e.message : "매입처 수정 실패", 400);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await requireApiVault();
    const id = Number(req.nextUrl.searchParams.get("id"));
    if (!id) return jsonError("ID가 필요합니다.");
    const existing = await prisma.purchaseSupplier.findUnique({ where: { id } });
    if (!existing) return jsonError("없음", 404);
    assertAccess(session.user.role, session.user.branchIds, existing);
    await prisma.purchaseSupplier.delete({ where: { id } });
    return jsonOk({ deleted: true });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError(e instanceof Error ? e.message : "매입처 삭제 실패", 400);
  }
}