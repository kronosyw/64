import { EmployeeCategory, EmploymentStatus, PayBasis, PayrollTaxType, Role } from "@prisma/client";
import { hoursBetween, isWeekendDow, netWorkHours, utcDowFromWorkDate } from "@/lib/schedule-hours";

/** 평일(월~금) 스케줄 보드 기본 휴게 — 급여 집계 시 start/end만 있을 때 적용 */
export const PAYROLL_WEEKDAY_BREAK_MINUTES = 90;
/** 평일 휴게 적용 최소 구간 근무시간(초과 시에만 1.5h) — PAYROLL_CREATE_PRINT_SPEC */
export const PAYROLL_WEEKDAY_BREAK_MIN_RAW_HOURS = 5;

export function countWeekdays(year: number, month: number) {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let count = 0;
  for (let day = 1; day <= days; day += 1) {
    const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (dow >= 1 && dow <= 5) count += 1;
  }
  return Math.max(count, 1);
}

export function calcTax4(pay: number) {
  const nationalPension = pay * 0.045;
  const health = pay * 0.03545;
  const longTerm = health * 0.1281;
  const employment = pay * 0.009;
  return Math.round(nationalPension + health + longTerm + employment);
}

export function calcTax33(pay: number) {
  const incomeTax = Math.floor((pay * 0.03) / 10) * 10;
  const localTax = Math.floor((incomeTax * 0.1) / 10) * 10;
  return incomeTax + localTax;
}

const PAYROLL_WEEKDAY_BREAK_HOURS = PAYROLL_WEEKDAY_BREAK_MINUTES / 60;

function payrollWeekdayBreakMinutes(rawHours: number) {
  return rawHours > PAYROLL_WEEKDAY_BREAK_MIN_RAW_HOURS ? PAYROLL_WEEKDAY_BREAK_MINUTES : 0;
}

function scheduleWorkDateIso(workDate: Date | string) {
  if (typeof workDate === "string") return workDate.slice(0, 10);
  return workDate.toISOString().slice(0, 10);
}

/** 주말: 휴게 0. 예전에 90분 차감 저장된 일정은 실근무를 구간 전체로 복구 */
function payrollHoursForWeekend(
  raw: number,
  workHours: unknown,
  round2: (n: number) => number,
): { netHours: number; breakHours: number } {
  if (raw <= 0) return { netHours: 0, breakHours: 0 };
  const stored =
    workHours != null && workHours !== "" && Number(workHours) > 0 ? Number(workHours) : null;
  if (stored == null) return { netHours: round2(raw), breakHours: 0 };
  const impliedBreak = raw - stored;
  if (Math.abs(impliedBreak - PAYROLL_WEEKDAY_BREAK_HOURS) < 0.05) {
    return { netHours: round2(raw), breakHours: 0 };
  }
  return { netHours: round2(Math.min(stored, raw)), breakHours: 0 };
}

type ScheduleHoursInput = {
  workDate: Date | string;
  workType: string;
  startTime: string | null;
  endTime: string | null;
  workHours: unknown;
};

/** 일별 실근무·휴게(시간) — 급여 집계와 동일 규칙 */
export function payrollHoursFromSchedule(schedule: ScheduleHoursInput): {
  netHours: number;
  breakHours: number;
} {
  if (schedule.workType === "OFF") return { netHours: 0, breakHours: 0 };

  const raw = hoursBetween(schedule.startTime, schedule.endTime);
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const weekend = isWeekendDow(utcDowFromWorkDate(scheduleWorkDateIso(schedule.workDate)));

  if (weekend) {
    return payrollHoursForWeekend(raw, schedule.workHours, round2);
  }

  const breakMinutes = payrollWeekdayBreakMinutes(raw);

  if (schedule.workHours != null && Number(schedule.workHours) > 0) {
    const stored = Number(schedule.workHours);
    if (raw > 0 && Math.abs(stored - raw) < 0.02) {
      const net = netWorkHours(schedule.startTime, schedule.endTime, breakMinutes);
      return { netHours: net, breakHours: round2(Math.max(0, raw - net)) };
    }
    if (raw <= PAYROLL_WEEKDAY_BREAK_MIN_RAW_HOURS) {
      return { netHours: round2(stored), breakHours: 0 };
    }
    const breakHours = raw > 0 ? Math.max(0, raw - stored) : PAYROLL_WEEKDAY_BREAK_HOURS;
    return { netHours: stored, breakHours: round2(breakHours) };
  }

  const net = netWorkHours(schedule.startTime, schedule.endTime, breakMinutes);
  return { netHours: net, breakHours: round2(Math.max(0, raw - net)) };
}

/** 스케줄 → 실근무·휴게·근무일·초과시간 (평일 휴게 1시간 30분 반영). */
export function aggregateSchedules(schedules: Array<ScheduleHoursInput>) {
  let actualHours = 0;
  let breakHours = 0;
  let workDays = 0;
  let offDays = 0;

  for (const schedule of schedules) {
    if (schedule.workType === "OFF") {
      offDays += 1;
      continue;
    }
    workDays += 1;
    const day = payrollHoursFromSchedule(schedule);
    actualHours += day.netHours;
    breakHours += day.breakHours;
  }

  actualHours = Math.round(actualHours * 100) / 100;
  breakHours = Math.round(breakHours * 100) / 100;
  const overtimeHours = deriveOvertimeHours(actualHours, workDays);
  return { actualHours, breakHours, workDays, offDays, overtimeHours };
}

/** 초과시간 = 실근무합 − (근무일 × 10), 0 미만이면 0 */
export function deriveOvertimeHours(actualHours: number, workDays: number) {
  const actual = Number(actualHours);
  const days = Number(workDays);
  if (!Number.isFinite(actual) || !Number.isFinite(days)) return 0;
  return Math.max(0, Math.round((actual - days * 10) * 100) / 100);
}

export function resolveCategory(role: Role | string, insuranceType: string) {
  if (role === Role.PARTTIME || role === "PARTTIME") return EmployeeCategory.BUSINESS_INCOME_33;
  if (insuranceType === "THREE_POINT_THREE") return EmployeeCategory.BUSINESS_INCOME_33;
  return EmployeeCategory.FULL_TIME_4INS;
}

export function defaultPayBasisForCategory(category: EmployeeCategory, empPayBasis: string) {
  if (category === EmployeeCategory.FULL_TIME_4INS) return "MONTHLY";
  if (category === EmployeeCategory.DAILY) return "HOURLY";
  return empPayBasis === "HOURLY" ? "HOURLY" : "MONTHLY";
}

export function isHourlyPayrollItem(category: EmployeeCategory | string, payBasis: string) {
  if (category === EmployeeCategory.DAILY || category === "DAILY") return true;
  if (category === EmployeeCategory.BUSINESS_INCOME_33 || category === "BUSINESS_INCOME_33") {
    return payBasis === "HOURLY";
  }
  return false;
}

/** 추가근무 수당에 쓰는 시급 (월급제 3.3%는 연장시급 = 월급÷252|260). */
export function payrollExtraHourlyRate(
  category: EmployeeCategory,
  monthlySalary: number,
  weekMode: number,
  isPartTimeHourly: boolean,
) {
  if (category === EmployeeCategory.FULL_TIME_4INS) return 0;
  if (category === EmployeeCategory.BUSINESS_INCOME_33 && !isPartTimeHourly) {
    const divisor = weekMode === 6 ? 260 : 252;
    return monthlySalary > 0 ? Math.round(monthlySalary / divisor) : 0;
  }
  return monthlySalary > 0 ? monthlySalary : 0;
}

export function calcPayrollItem(input: {
  category: EmployeeCategory;
  monthlySalary: number;
  actualHours: number;
  overtimeHours: number;
  workDays: number;
  weekMode?: number;
  year: number;
  month: number;
  taxType: PayrollTaxType;
  isFullAttendance: boolean;
  isPartTimeHourly?: boolean;
}) {
  const {
    category,
    monthlySalary,
    actualHours,
    overtimeHours,
    workDays,
    weekMode = 5,
    year,
    month,
    taxType,
    isFullAttendance,
    isPartTimeHourly = false,
  } = input;

  let basePay = 0;
  let overtimePay = 0;

  const extraHours = Math.max(0, Number(overtimeHours) || 0);
  const extraRate = payrollExtraHourlyRate(category, monthlySalary, weekMode, isPartTimeHourly);
  const extraPay = Math.round(extraHours * extraRate);

  if (category === EmployeeCategory.FULL_TIME_4INS) {
    basePay = monthlySalary;
    overtimePay = 0;
  } else if (category === EmployeeCategory.BUSINESS_INCOME_33) {
    if (isPartTimeHourly) {
      basePay = Math.round(monthlySalary * actualHours);
      overtimePay = extraPay;
    } else {
      if (isFullAttendance) {
        basePay = monthlySalary;
      } else {
        const weekdays = countWeekdays(year, month);
        const dailyRate = monthlySalary / weekdays;
        basePay = Math.round(workDays * dailyRate);
      }
      overtimePay = extraPay;
    }
  } else {
    basePay = Math.round(monthlySalary * actualHours);
    overtimePay = extraPay;
  }

  const totalPay = basePay + overtimePay;
  const taxAmount =
    category === EmployeeCategory.FULL_TIME_4INS ? calcTax4(totalPay) : calcTax33(totalPay);
  const netPay = taxType === PayrollTaxType.POST_TAX ? totalPay : totalPay - taxAmount;

  return { basePay, overtimePay, totalPay, taxAmount, netPay };
}

/** 세전 지급액 기준 공제·세후 (수기 세전 입력용) */
export type EmpForPayroll = {
  id: number;
  name: string;
  role: Role | string;
  insuranceType: string;
  payBasis: PayBasis | string;
  ssn: string | null;
  hireDate: Date | null;
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  monthlySalary: number | null;
  workDaysPerWeek: number;
  status: EmploymentStatus | string;
};

/** 직원 마스터 + 해당 월 스케줄 → payroll_items 생성 데이터 */
export function buildPayrollItemFromEmployee(input: {
  payrollId: number;
  sortOrder: number;
  emp: EmpForPayroll;
  schedules: ScheduleHoursInput[];
  year: number;
  month: number;
  taxType: PayrollTaxType;
}) {
  const { payrollId, sortOrder, emp, schedules, year, month, taxType } = input;
  const agg = aggregateSchedules(schedules);
  const category = resolveCategory(emp.role, emp.insuranceType);
  const weekMode = emp.workDaysPerWeek === 6 ? 6 : 5;
  const payBasisStr = defaultPayBasisForCategory(category, String(emp.payBasis));
  const payBasis = payBasisStr === "HOURLY" ? PayBasis.HOURLY : PayBasis.MONTHLY;
  const isPartTimeHourly = isHourlyPayrollItem(category, payBasisStr);
  const monthlySalary = emp.monthlySalary || 0;
  const isHired = Boolean(
    emp.hireDate &&
      emp.hireDate.getUTCFullYear() === year &&
      emp.hireDate.getUTCMonth() + 1 === month,
  );
  const isRetired = emp.status !== EmploymentStatus.ACTIVE;
  const isFullAttendance = agg.workDays > 0 && !isHired && !isRetired;
  const calc = calcPayrollItem({
    category,
    monthlySalary,
    actualHours: agg.actualHours,
    overtimeHours: agg.overtimeHours,
    workDays: agg.workDays,
    weekMode,
    year,
    month,
    taxType,
    isFullAttendance,
    isPartTimeHourly,
  });

  return {
    payrollId,
    employeeId: emp.id,
    sortOrder,
    employeeCategory: category,
    employeeName: emp.name,
    ssn: emp.ssn,
    hireDate: emp.hireDate,
    bankName: emp.bankName,
    accountNumber: emp.accountNumber,
    accountHolder: emp.accountHolder,
    monthlySalary,
    payBasis,
    actualHours: agg.actualHours,
    breakHours: agg.breakHours,
    overtimeHours: agg.overtimeHours,
    isFullAttendance,
    isHired,
    isRetired,
    workDays: agg.workDays,
    offDays: agg.offDays,
    weekMode,
    ...calc,
  };
}

export function calcTotalsFromPreTax(
  category: EmployeeCategory,
  totalPay: number,
  taxType: PayrollTaxType,
) {
  const total = Math.round(Math.max(0, Number(totalPay) || 0));
  const taxAmount =
    category === EmployeeCategory.FULL_TIME_4INS ? calcTax4(total) : calcTax33(total);
  const netPay = taxType === PayrollTaxType.POST_TAX ? total : total - taxAmount;
  return { totalPay: total, taxAmount, netPay };
}

