import { Role } from "@prisma/client";
import { canPickPayrollEmployeesWide } from "@/lib/roles";

/** 급여대장에 수기 추가 가능한 직원 조회 조건 */
export function payrollEmployeePickWhere(branchId: number, actorRole: string) {
  if (canPickPayrollEmployeesWide(actorRole)) {
    return {
      role: { in: [Role.MANAGER, Role.STAFF, Role.PARTTIME, Role.OWNER] },
    };
  }
  return {
    OR: [
      { branchId, role: { in: [Role.MANAGER, Role.STAFF, Role.PARTTIME] } },
      { role: Role.OWNER, ownerBranches: { some: { branchId } } },
    ],
  };
}

export function payrollEmployeeAddWhere(
  branchId: number,
  actorRole: string,
  employeeIds: number[],
) {
  return {
    AND: [{ id: { in: employeeIds } }, payrollEmployeePickWhere(branchId, actorRole)],
  };
}