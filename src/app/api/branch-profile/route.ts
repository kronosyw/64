import { NextRequest } from "next/server";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureBranch, jsonError, jsonOk } from "@/lib/api";
import { isBranchDocKind } from "@/lib/branch-profile";
import { readUploadFiles } from "@/lib/vault";
import { requireBranchProfileSession } from "@/lib/branch-profile-api";

function serializeBranch(branch: {
  id: number;
  name: string;
  code: string | null;
  address: string | null;
  phone: string | null;
  businessNumber: string | null;
  bankAccount: string | null;
  documents?: Array<{
    id: number;
    kind: string;
    fileName: string;
    mimeType: string;
    size: number;
    updatedAt: Date;
  }>;
}) {
  return {
    id: branch.id,
    name: branch.name,
    code: branch.code,
    address: branch.address,
    phone: branch.phone,
    businessNumber: branch.businessNumber,
    bankAccount: branch.bankAccount,
    documents: (branch.documents ?? []).map((doc) => ({
      id: doc.id,
      kind: doc.kind,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      size: doc.size,
      updatedAt: doc.updatedAt,
      url: `/api/branch-profile/file?id=${doc.id}`,
    })),
  };
}

export async function GET(req: NextRequest) {
  try {
    const session = await requireBranchProfileSession();
    const all = session.user.role === Role.SUPERADMIN;
    const branchIdRaw = req.nextUrl.searchParams.get("branchId");
    const branchId = branchIdRaw
      ? Number(branchIdRaw)
      : session.user.branchIds[0] ?? null;
    if (!branchId) return jsonOk({ profile: null, branches: [] });
    if (!all) ensureBranch(session.user.branchIds, branchId);

    const branch = await prisma.branch.findUnique({
      where: { id: branchId, isActive: true },
      include: { documents: { orderBy: { kind: "asc" } } },
    });
    if (!branch) return jsonError("지점이 없습니다.", 404);

    const branches = all
      ? await prisma.branch.findMany({
          where: { isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : await prisma.branch.findMany({
          where: { id: { in: session.user.branchIds }, isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        });

    return jsonOk({ profile: serializeBranch(branch), branches });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError("지점 정보 조회 실패", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireBranchProfileSession();
    const contentType = req.headers.get("content-type") || "";
    const isMultipart = contentType.includes("multipart/form-data");

    if (isMultipart) {
      const form = await req.formData();
      const branchId = Number(form.get("branchId"));
      const kind = String(form.get("kind") || "").trim();
      if (!branchId) return jsonError("지점을 선택하세요.");
      if (!isBranchDocKind(kind)) return jsonError("문서 종류가 올바르지 않습니다.");
      if (session.user.role !== Role.SUPERADMIN) ensureBranch(session.user.branchIds, branchId);

      const branch = await prisma.branch.findFirst({ where: { id: branchId, isActive: true } });
      if (!branch) return jsonError("지점이 없습니다.", 404);

      let files;
      try {
        files = await readUploadFiles(form, "file");
      } catch (err) {
        return jsonError(err instanceof Error ? err.message : "파일 업로드 실패");
      }
      const file = files[0];
      if (!file) return jsonError("파일을 선택하세요.");

      await prisma.branchDocument.upsert({
        where: { branchId_kind: { branchId, kind } },
        create: {
          branchId,
          kind,
          fileName: file.fileName,
          mimeType: file.mimeType,
          size: file.size,
          data: new Uint8Array(file.data),
        },
        update: {
          fileName: file.fileName,
          mimeType: file.mimeType,
          size: file.size,
          data: new Uint8Array(file.data),
        },
      });

      const full = await prisma.branch.findUnique({
        where: { id: branchId },
        include: { documents: { orderBy: { kind: "asc" } } },
      });
      return jsonOk({ profile: full ? serializeBranch(full) : null });
    }

    const body = await req.json().catch(() => ({}));
    const branchId = Number(body.branchId);
    if (!branchId) return jsonError("지점을 선택하세요.");
    if (session.user.role !== Role.SUPERADMIN) ensureBranch(session.user.branchIds, branchId);

    const branch = await prisma.branch.update({
      where: { id: branchId },
      data: {
        businessNumber:
          body.businessNumber !== undefined
            ? body.businessNumber
              ? String(body.businessNumber).trim()
              : null
            : undefined,
        bankAccount:
          body.bankAccount !== undefined
            ? body.bankAccount
              ? String(body.bankAccount).trim()
              : null
            : undefined,
      },
      include: { documents: { orderBy: { kind: "asc" } } },
    });

    return jsonOk({ profile: serializeBranch(branch) });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError(e instanceof Error ? e.message : "지점 정보 저장 실패", 400);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await requireBranchProfileSession();
    const docId = Number(req.nextUrl.searchParams.get("docId"));
    if (!docId) return jsonError("문서 ID가 필요합니다.");

    const doc = await prisma.branchDocument.findUnique({
      where: { id: docId },
      include: { branch: { select: { id: true } } },
    });
    if (!doc) return jsonError("없음", 404);
    if (session.user.role !== Role.SUPERADMIN) ensureBranch(session.user.branchIds, doc.branchId);

    await prisma.branchDocument.delete({ where: { id: docId } });
    const full = await prisma.branch.findUnique({
      where: { id: doc.branchId },
      include: { documents: { orderBy: { kind: "asc" } } },
    });
    return jsonOk({ profile: full ? serializeBranch(full) : null });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError("문서 삭제 실패", 400);
  }
}