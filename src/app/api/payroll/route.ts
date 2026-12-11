import { NextRequest } from "next/server";
import { EmploymentStatus, InsuranceType, PayBasis, PayrollStatus, PayrollTaxType, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureBranch, jsonError, jsonOk, parseBranchId, requireApiOps } from "@/lib/api";
import {
  aggregateSchedules,
  buildPayrollItemFromEmployee,
  calcPayrollItem,
  calcTotalsFromPreTax,
  defaultPayBasisForCategory,
  isHourlyPayrollItem,
  resolveCategory,
} from "@/lib/payroll";
import { parseOptionalDate } from "@/lib/hr";
import { payrollEmployeeAddWhere } from "@/lib/payroll-employees";

const payrollDetailInclude = {
  items: {
    orderBy: { sortOrder: "asc" as const },
    include: { extraPayments: { orderBy: { sortOrder: "asc" as const } } },
  },
  branch: true,
};

async function syncPayrollExtraPayments(
  payrollId: number,
  rows: Array<{ id?: number | string; payrollItemId: number; label: string; amount: number }>,
  deletedIds: number[],
) {
  if (deletedIds.length) {
    await prisma.payrollExtraPayment.deleteMany({
      where: { id: { in: deletedIds }, payrollItem: { payrollId } },
    });
  }
  let order = 0;
  for (const ep of rows) {
    const payrollItemId = Number(ep.payrollItemId);
    if (!payrollItemId) continue;
    const item = await prisma.payrollItem.findFirst({
      where: { id: payrollItemId, payrollId },
    });
    if (!item) continue;
    const label = String(ep.label || "기타").trim() || "기타";
    const amount = Math.round(Number(ep.amount) || 0);
    const rowId = typeof ep.id === "number" ? ep.id : Number(ep.id);
    if (Number.isFinite(rowId) && rowId > 0) {
      await prisma.payrollExtraPayment.updateMany({
        where: { id: rowId, payrollItemId },
        data: { label, amount, sortOrder: order++ },
      });
    } else {
      await prisma.payrollExtraPayment.create({
        data: { payrollItemId, label, amount, sortOrder: order++ },
      });
    }
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await requireApiOps();
    const branchId = parseBranchId(req.nextUrl.searchParams.get("branchId"), session.user.branchIds);
    if (!branchId) return jsonError("지점 없음", 403);
    const id = req.nextUrl.searchParams.get("id");

    if (id) {
      const payroll = await prisma.payroll.findUnique({
        where: { id: Number(id) },
        include: payrollDetailInclude,
      });
      if (!payroll || !session.user.branchIds.includes(payroll.branchId)) {
        return jsonError("없음", 404);
      }
      return jsonOk({ payroll });
    }

    const list = await prisma.payroll.findMany({
      where: { branchId },
      orderBy: [{ year: "desc" }, { month: "desc" }],
      include: { _count: { select: { items: true } }, branch: true },
    });
    return jsonOk({ payrolls: list, branchId });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError("급여 조회 실패", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireApiOps();
    const body = await req.json();
    const branchId = Number(body.branchId);
    ensureBranch(session.user.branchIds, branchId);
    const year = Number(body.year);
    const month = Number(body.month);
    const taxType = (body.taxType as PayrollTaxType) || PayrollTaxType.PRE_TAX;

    const start = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(year, month, 0));

    const schedules = await prisma.schedule.findMany({
      where: { branchId, workDate: { gte: start, lte: end } },
    });
    const scheduledEmployeeIds = [...new Set(schedules.map((s) => s.employeeId))];

    const employees = await prisma.employee.findMany({
      where: {
        role: { in: [Role.MANAGER, Role.STAFF, Role.PARTTIME] },
        OR: [
          { branchId, status: EmploymentStatus.ACTIVE },
          { id: { in: scheduledEmployeeIds }, branchId },
        ],
      },
    });

    const payroll = await prisma.payroll.upsert({
      where: { branchId_year_month: { branchId, year, month } },
      create: { branchId, year, month, taxType, status: PayrollStatus.DRAFT, memo: body.memo || null },
      update: { taxType, memo: body.memo || null, status: PayrollStatus.DRAFT },
    });

    await prisma.payrollItem.deleteMany({ where: { payrollId: payroll.id } });

    const items = employees.map((emp, idx) =>
      buildPayrollItemFromEmployee({
        payrollId: payroll.id,
        sortOrder: idx,
        emp,
        schedules: schedules.filter((s) => s.employeeId === emp.id),
        year,
        month,
        taxType,
      }),
    );

    if (items.length) await prisma.payrollItem.createMany({ data: items });

    const full = await prisma.payroll.findUnique({
      where: { id: payroll.id },
      include: payrollDetailInclude,
    });
    return jsonOk({ payroll: full });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError(e instanceof Error ? e.message : "급여 생성 실패", 400);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireApiOps();
    const body = await req.json();
    const id = Number(body.id);
    const existing = await prisma.payroll.findUnique({ where: { id } });
    if (!existing) return jsonError("없음", 404);
    ensureBranch(session.user.branchIds, existing.branchId);

    if (body.status === PayrollStatus.PAID && !existing.officialLedgerAt && !body.markOfficialLedger) {
      return jsonError("세무 급여대장을 저장한 뒤 지급완료 처리하세요.");
    }

    if (Array.isArray(body.deleteItemIds) && body.deleteItemIds.length) {
      if (existing.status !== PayrollStatus.DRAFT) {
        return jsonError("작성중일 때만 항목을 삭제할 수 있습니다.");
      }
      const deleteIds = (body.deleteItemIds as unknown[])
        .map((raw) => Number(raw))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (deleteIds.length) {
        await prisma.payrollExtraPayment.deleteMany({
          where: { payrollItem: { payrollId: id, id: { in: deleteIds } } },
        });
        await prisma.payrollItem.deleteMany({
          where: { payrollId: id, id: { in: deleteIds } },
        });
      }
    }

    if (Array.isArray(body.officialItems)) {
      if (existing.status !== PayrollStatus.DONE) {
        return jsonError("작성완료 상태에서만 세무 급여대장을 입력할 수 있습니다.");
      }
      for (const item of body.officialItems) {
        const itemId = Number(item.id);
        if (!itemId) continue;
        const row = await prisma.payrollItem.findFirst({
          where: { id: itemId, payrollId: id },
        });
        if (!row) continue;
        await prisma.payrollItem.update({
          where: { id: itemId },
          data: {
            incomeTax: Number(item.incomeTax ?? 0),
            localIncomeTax: Number(item.localIncomeTax ?? 0),
            nationalPension: Number(item.nationalPension ?? 0),
            healthInsurance: Number(item.healthInsurance ?? 0),
            longTermCare: Number(item.longTermCare ?? 0),
            employmentIns: Number(item.employmentIns ?? 0),
            finalPay: Number(item.finalPay ?? 0),
          },
        });
      }
      if (body.markOfficialLedger) {
        await prisma.payroll.update({
          where: { id },
          data: { officialLedgerAt: new Date() },
        });
      }
    }

    if (Array.isArray(body.items)) {
      if (existing.status !== PayrollStatus.DRAFT) {
        return jsonError("작성중일 때만 내부 대장을 수정할 수 있습니다.");
      }
      for (const item of body.items) {
        const itemId = Number(item.id);
        if (!itemId) continue;
        const row = await prisma.payrollItem.findFirst({
          where: { id: itemId, payrollId: id },
        });
        if (!row) continue;
        const monthlySalary =
          item.monthlySalary !== undefined ? Number(item.monthlySalary) : Number(row.monthlySalary || 0);
        const workDays = item.workDays !== undefined ? Number(item.workDays) : row.workDays;
        const actualHours =
          item.actualHours !== undefined ? Number(item.actualHours) : Number(row.actualHours);
        const overtimeHours =
          item.overtimeHours !== undefined ? Number(item.overtimeHours) : Number(row.overtimeHours);
        const offDays = item.offDays !== undefined ? Number(item.offDays) : row.offDays;
        const weekMode = item.weekMode !== undefined ? Number(item.weekMode) : row.weekMode;
        const isFullAttendance =
          item.isFullAttendance !== undefined ? Boolean(item.isFullAttendance) : row.isFullAttendance;
        const category = item.employeeCategory || row.employeeCategory;
        const taxType = (body.taxType as PayrollTaxType) || existing.taxType;
        let payBasis = row.payBasis;
        if (item.payBasis !== undefined) {
          payBasis =
            item.payBasis === "HOURLY" || item.payBasis === PayBasis.HOURLY
              ? PayBasis.HOURLY
              : PayBasis.MONTHLY;
        }
        const payBasisStr = payBasis === PayBasis.HOURLY ? "HOURLY" : "MONTHLY";
        const isPartTimeHourly = isHourlyPayrollItem(category, payBasisStr);
        const calc = calcPayrollItem({
          category,
          monthlySalary,
          actualHours,
          overtimeHours,
          workDays,
          weekMode,
          year: existing.year,
          month: existing.month,
          taxType,
          isFullAttendance,
          isPartTimeHourly,
        });
        const manualTotalPay =
          item.manualTotalPay === true && item.totalPay !== undefined && item.totalPay !== null;
        const payTotals = manualTotalPay
          ? {
              ...calc,
              ...calcTotalsFromPreTax(category, Number(item.totalPay), taxType),
            }
          : calc;
        const hireDate =
          item.hireDate !== undefined ? parseOptionalDate(item.hireDate) : undefined;

        await prisma.payrollItem.update({
          where: { id: itemId },
          data: {
            employeeName: item.employeeName !== undefined ? String(item.employeeName) : undefined,
            ssn: item.ssn !== undefined ? item.ssn || null : undefined,
            hireDate,
            monthlySalary,
            payBasis,
            actualHours,
            overtimeHours,
            workDays,
            offDays,
            weekMode,
            isFullAttendance,
            itemNotes: item.itemNotes !== undefined ? item.itemNotes || null : undefined,
            bankName: item.bankName !== undefined ? item.bankName || null : undefined,
            accountNumber: item.accountNumber !== undefined ? item.accountNumber || null : undefined,
            accountHolder: item.accountHolder !== undefined ? item.accountHolder || null : undefined,
            ...payTotals,
          },
        });

        if (row.employeeId && body.syncEmployees !== false) {
          const emp = await prisma.employee.findUnique({ where: { id: row.employeeId } });
          if (emp) {
            const empData: {
              ssn?: string | null;
              hireDate?: Date | null;
              monthlySalary?: number | null;
              payBasis?: PayBasis;
              workDaysPerWeek?: number;
            } = {};
            if (item.ssn !== undefined) empData.ssn = item.ssn ? String(item.ssn).trim() : null;
            if (item.hireDate !== undefined) empData.hireDate = hireDate;
            if (item.monthlySalary !== undefined) {
              empData.monthlySalary = monthlySalary > 0 ? monthlySalary : null;
            }
            if (item.weekMode !== undefined) {
              empData.workDaysPerWeek = weekMode === 6 ? 6 : 5;
            }
            if (item.payBasis !== undefined && emp.insuranceType !== InsuranceType.FOUR_INSURANCE) {
              empData.payBasis = payBasis;
            }
            if (Object.keys(empData).length > 0) {
              await prisma.employee.update({ where: { id: row.employeeId }, data: empData });
            }
          }
        }
      }
    }

    if (Array.isArray(body.addEmployeeIds) && body.addEmployeeIds.length) {
      if (existing.status !== PayrollStatus.DRAFT) {
        return jsonError("작성중일 때만 인원을 추가할 수 있습니다.");
      }
      const payrollId = id;
      const branchId = existing.branchId;
      const year = existing.year;
      const month = existing.month;
      const taxType = (body.taxType as PayrollTaxType) || existing.taxType;
      const start = new Date(Date.UTC(year, month - 1, 1));
      const end = new Date(Date.UTC(year, month, 0));
      const schedules = await prisma.schedule.findMany({
        where: { branchId, workDate: { gte: start, lte: end } },
      });
      const existingItems = await prisma.payrollItem.findMany({
        where: { payrollId },
        select: { employeeId: true },
      });
      const onLedger = new Set(
        existingItems.map((row) => row.employeeId).filter((v): v is number => v != null),
      );
      const wantIds: number[] = [];
      const seen = new Set<number>();
      for (const raw of body.addEmployeeIds as unknown[]) {
        const n = Number(raw);
        if (!Number.isFinite(n) || n <= 0 || onLedger.has(n) || seen.has(n)) continue;
        seen.add(n);
        wantIds.push(n);
      }
      if (wantIds.length) {
        const employees = await prisma.employee.findMany({
          where: payrollEmployeeAddWhere(branchId, session.user.role, wantIds),
        });
        const maxSort = await prisma.payrollItem.aggregate({
          where: { payrollId },
          _max: { sortOrder: true },
        });
        let sortOrder = (maxSort._max.sortOrder ?? -1) + 1;
        for (const emp of employees) {
          await prisma.payrollItem.create({
            data: buildPayrollItemFromEmployee({
              payrollId,
              sortOrder: sortOrder++,
              emp,
              schedules: schedules.filter((s) => s.employeeId === emp.id),
              year,
              month,
              taxType,
            }),
          });
        }
      }
    }

    if (body.saveExtraPayments) {
      if (existing.status === PayrollStatus.PAID) {
        return jsonError("지급완료 후에는 추가 지급을 수정할 수 없습니다.");
      }
      if (Array.isArray(body.extraPayments)) {
        const deletedIds = (Array.isArray(body.deletedExtraIds) ? body.deletedExtraIds : []).map(
          Number,
        ).filter((n: number) => n > 0);
        await syncPayrollExtraPayments(id, body.extraPayments, deletedIds);
      }
    }

    const payroll = await prisma.payroll.update({
      where: { id },
      data: {
        status: body.status || undefined,
        memo: body.memo !== undefined ? body.memo : undefined,
        taxType: body.taxType || undefined,
      },
      include: payrollDetailInclude,
    });
    return jsonOk({ payroll });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError(e instanceof Error ? e.message : "급여 수정 실패", 400);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await requireApiOps();
    const id = Number(req.nextUrl.searchParams.get("id") || (await req.json().catch(() => ({}))).id);
    if (!id) return jsonError("급여 ID가 필요합니다.");
    const existing = await prisma.payroll.findUnique({ where: { id } });
    if (!existing) return jsonError("없음", 404);
    ensureBranch(session.user.branchIds, existing.branchId);
    await prisma.payrollItem.deleteMany({ where: { payrollId: id } });
    await prisma.payroll.delete({ where: { id } });
    return jsonOk({ deleted: true });
  } catch (e) {
    if (e instanceof Response) return e;
    return jsonError(e instanceof Error ? e.message : "급여 삭제 실패", 400);
  }
}
