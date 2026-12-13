import { Role } from "@prisma/client";
import { requireApiSession } from "@/lib/api";

/** 사장·최고관리자 — 내 지점 정보 */
export async function requireBranchProfileSession() {
  const session = await requireApiSession();
  if (session.user.role !== Role.SUPERADMIN && session.user.role !== Role.OWNER) {
    throw new Response(JSON.stringify({ success: false, message: "사장 또는 최고관리자만 가능합니다." }), {
      status: 403,
    });
  }
  return session;
}