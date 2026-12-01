import { EmployeeCategory } from "@prisma/client";

export type OfficialDeductionFields = {
  incomeTax: number;
  localIncomeTax: number;
  nationalPension: number;
  healthInsurance: number;
  longTermCare: number;
  employmentIns: number;
  finalPay: number;
};

export function sumOfficialDeductions(fields: OfficialDeductionFields) {
  return (
    fields.incomeTax +
    fields.localIncomeTax +
    fields.nationalPension +
    fields.healthInsurance +
    fields.longTermCare +
    fields.employmentIns
  );
}

export function calcFinalPayFromGross(gross: number, fields: OfficialDeductionFields) {
  return Math.max(0, gross - sumOfficialDeductions(fields));
}

/** 세무·급여 시스템 추정치 → 세무사 대장 입력 초안. */
export function suggestOfficialDeductions(
  category: EmployeeCategory | string,
  grossPay: number,
): OfficialDeductionFields {
  const gross = Math.max(0, Math.round(grossPay));
  if (category === EmployeeCategory.BUSINESS_INCOME_33 || category === "BUSINESS_INCOME_33") {
    const incomeTax = Math.floor((gross * 0.03) / 10) * 10;
    const localIncomeTax = Math.floor((incomeTax * 0.1) / 10) * 10;
    return {
      incomeTax,
      localIncomeTax,
      nationalPension: 0,
      healthInsurance: 0,
      longTermCare: 0,
      employmentIns: 0,
      finalPay: Math.max(0, gross - incomeTax - localIncomeTax),
    };
  }
  if (category === EmployeeCategory.FULL_TIME_4INS || category === "FULL_TIME_4INS") {
    const nationalPension = Math.round(gross * 0.045);
    const healthInsurance = Math.round(gross * 0.03545);
    const longTermCare = Math.round(healthInsurance * 0.1281);
    const employmentIns = Math.round(gross * 0.009);
    const fields = {
      incomeTax: 0,
      localIncomeTax: 0,
      nationalPension,
      healthInsurance,
      longTermCare,
      employmentIns,
      finalPay: 0,
    };
    fields.finalPay = calcFinalPayFromGross(gross, fields);
    return fields;
  }
  const incomeTax = Math.floor((gross * 0.03) / 10) * 10;
  const localIncomeTax = Math.floor((incomeTax * 0.1) / 10) * 10;
  return {
    incomeTax,
    localIncomeTax,
    nationalPension: 0,
    healthInsurance: 0,
    longTermCare: 0,
    employmentIns: 0,
    finalPay: Math.max(0, gross - incomeTax - localIncomeTax),
  };
}