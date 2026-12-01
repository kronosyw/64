import { PayrollStatus, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError, jsonOk, requireApiSession } from "@/lib/api";

const SELF_VIEW_ROLES: Role[] = [Role.SUPERADMIN, Role.OWNER, Role.MANAGER, Role.STAFF, Role.PARTTIME];

export async function GET() {
  try {
    const session = await requireApiSession();
    const role = session.user.role;
    if (!SELF_VIEW_ROLES.includes(role)) {
      return jsonError("권한이 없습니다.", 403);
    }

    const employeeId = Number(session.user.id);
    const items = await prisma.payrollItem.findMany({
      where: {
        employeeId,
        payroll: {
          officialLedgerAt: { not: null },
          status: { in: [PayrollStatus.DONE, PayrollStatus.PAID] },
        },
      },
      include: {
        payroll: { include: { branch: true } },
      },
      orderBy: [{ payroll: { year: "desc" } }, { payroll: { month: "desc" } }],
      take: 24,
    });

    const payslips = items.map((item) => ({
      id: item.id,
      payrollId: item.payrollId,
      year: item.payroll.year,
      month: item.payroll.month,
      branchName: item.payroll.branch.name,
      status: item.payroll.status,
      employeeName: item.employeeName,
      employeeCategory: item.employeeCategory,
      workDays: item.workDays,
      offDays: item.offDays,
      actualHours: item.actualHours,
      overtimeHours: item.overtimeHours,
      monthlySalary: item.monthlySalary,
      totalPay: item.totalPay,
      incomeTax: item.incomeTax,
      localIncomeTax: item.localIncomeTax,
      nationalPension: item.nationalPension,
      healthInsurance: item.healthInsurance,
      longTermCare: item.longTermCare,
      employmentIns: item.employmentIns,
      finalPay: item.finalPay,
      payBasis: item.payBasis,
      officialLedgerAt: item.payroll.officialLedgerAt,
    }));

    return jsonOk({ payslips });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError("급여 명세 조회 실패", 500);
  }
}