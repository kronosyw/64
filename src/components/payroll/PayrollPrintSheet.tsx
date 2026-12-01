import { shortBranchLabel } from "@/lib/ads-ui";
import { toDateInput } from "@/lib/hr";

export type PayrollPrintItem = {
  id: number;
  employeeName: string;
  ssn: string | null;
  hireDate: string | null;
  monthlySalary: number | null;
  totalPay: number;
  workDays: number;
  isHired: boolean;
  isRetired: boolean;
  itemNotes: string | null;
};

function formatLedgerDate(value: string | Date | null | undefined) {
  const raw = toDateInput(value);
  if (!raw) return "연도. 월. 일.";
  const [y, m, d] = raw.split("-");
  return `${y}. ${m}. ${d}.`;
}

function formatSsn(ssn: string | null | undefined) {
  const clean = String(ssn ?? "").trim();
  return clean || "000000-0000000";
}

function formatMoney(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n) || n === 0) return "";
  return n.toLocaleString("ko-KR");
}

function padRows<T>(rows: T[], min: number, empty: () => T): T[] {
  const out = [...rows];
  while (out.length < min) out.push(empty());
  return out;
}

function branchTitleName(branchName: string) {
  const short = shortBranchLabel(branchName);
  return short.includes("점") ? short : `${short}점`;
}

type RowProps = {
  index: number;
  item?: PayrollPrintItem;
  taxPre: number;
  note?: string;
};

function FullTimeRow({ index, item, taxPre, note }: RowProps) {
  const empty = !item;
  return (
    <tr>
      <td>{index}</td>
      <td>{empty ? "" : item.employeeName}</td>
      <td>{empty ? "000000-0000000" : formatSsn(item.ssn)}</td>
      <td>{empty ? "연도. 월. 일." : formatLedgerDate(item.hireDate)}</td>
      <td className="text-right">{empty ? "" : formatMoney(item.monthlySalary)}</td>
      <td className="text-right">{empty ? "" : formatMoney(taxPre)}</td>
      <td>{empty ? "비고" : note ?? item.itemNotes ?? "비고"}</td>
    </tr>
  );
}

function BusinessRow({ index, item, taxPre, note }: RowProps) {
  const empty = !item;
  const noteText = empty
    ? "비고"
    : note ?? (item.itemNotes ? `(세전) ${item.itemNotes}` : "(세전) 비고");
  return (
    <tr>
      <td>{index}</td>
      <td>{empty ? "" : item.employeeName}</td>
      <td>{empty ? "000000-0000000" : formatSsn(item.ssn)}</td>
      <td>{empty ? "연도. 월. 일." : formatLedgerDate(item.hireDate)}</td>
      <td className="text-right">{empty ? "" : formatMoney(item.monthlySalary)}</td>
      <td className="text-right">{empty ? "" : formatMoney(taxPre)}</td>
      <td>{noteText}</td>
    </tr>
  );
}

function DailyRow({ index, item, taxPre, note }: RowProps) {
  const empty = !item;
  return (
    <tr>
      <td>{index}</td>
      <td>{empty ? "" : item.employeeName}</td>
      <td>{empty ? "000000-0000000" : formatSsn(item.ssn)}</td>
      <td>{empty ? "연도. 월. 일." : formatLedgerDate(item.hireDate)}</td>
      <td className="text-right">{empty ? "" : formatMoney(item.totalPay || item.monthlySalary)}</td>
      <td className="text-right">{empty ? "" : formatMoney(taxPre)}</td>
      <td className="text-center">{empty ? "0" : item.workDays}</td>
      <td>{empty ? "비고" : note ?? item.itemNotes ?? "비고"}</td>
    </tr>
  );
}

export function PayrollPrintSheet({
  branchName,
  month,
  four,
  three,
  daily,
}: {
  branchName: string;
  month: number;
  four: PayrollPrintItem[];
  three: PayrollPrintItem[];
  daily: PayrollPrintItem[];
}) {
  const preTax = (i: PayrollPrintItem) => i.totalPay;
  const sumFour = four.reduce((s, i) => s + preTax(i), 0);
  const sumThree = three.reduce((s, i) => s + preTax(i), 0);
  const sumDaily = daily.reduce((s, i) => s + preTax(i), 0);

  const mobility = four.filter((i) => i.isHired || i.isRetired);
  const mobilityPadded = padRows(mobility, 4, () => null as unknown as PayrollPrintItem).map((i) => i || null);

  const fourPadded = padRows(four, 6, () => null as unknown as PayrollPrintItem);
  const threePadded = padRows(three, 9, () => null as unknown as PayrollPrintItem);
  const dailyPadded = padRows(daily, 4, () => null as unknown as PayrollPrintItem);

  const loc = branchTitleName(branchName);

  return (
    <div className="payroll-print-form">
      <h1 className="payroll-print-title">
        육식사관학교 {loc} {month}월 인건비 현황
      </h1>

      <p className="payroll-print-section-title">1. 정직원 (4대보험 가입)</p>
      <table className="payroll-print-table">
        <thead>
          <tr>
            <th>구분</th>
            <th>성함</th>
            <th>주민등록번호</th>
            <th>입사년월일</th>
            <th>월급여액</th>
            <th>세전</th>
            <th>비고</th>
          </tr>
        </thead>
        <tbody>
          {fourPadded.map((item, idx) => (
            <FullTimeRow
              key={item?.id ?? `e-${idx}`}
              index={idx + 1}
              item={item ?? undefined}
              taxPre={item ? preTax(item) : 0}
            />
          ))}
          <tr className="payroll-print-sum">
            <td colSpan={4}>합 계</td>
            <td />
            <td className="text-right">{sumFour > 0 ? formatMoney(sumFour) : "-"}</td>
            <td />
          </tr>
        </tbody>
      </table>

      <table className="payroll-print-table payroll-print-subtable">
        <thead>
          <tr>
            <th>입사/퇴사</th>
            <th>성함</th>
            <th>주민등록번호</th>
            <th>입퇴사일</th>
            <th>계약월급여(입사)</th>
            <th>계약직여부</th>
            <th>퇴사사유</th>
          </tr>
        </thead>
        <tbody>
          {mobilityPadded.map((item, idx) => {
            if (!item) {
              return (
                <tr key={`m-empty-${idx}`}>
                  <td>-</td>
                  <td />
                  <td>000000-0000000</td>
                  <td>연도. 월. 일.</td>
                  <td className="text-right">0</td>
                  <td>정규직/계약직</td>
                  <td>개인사유</td>
                </tr>
              );
            }
            const label = item.isHired ? "입사" : item.isRetired ? "퇴사" : "-";
            return (
              <tr key={item.id}>
                <td>{label}</td>
                <td>{item.employeeName}</td>
                <td>{formatSsn(item.ssn)}</td>
                <td>{formatLedgerDate(item.hireDate)}</td>
                <td className="text-right">{formatMoney(item.monthlySalary) || "0"}</td>
                <td>정규직</td>
                <td>{item.isRetired ? item.itemNotes ?? "개인사유" : "-"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <p className="payroll-print-section-title">2. 사업소득자 (3.3% 프리랜서)</p>
      <table className="payroll-print-table">
        <thead>
          <tr>
            <th>구분</th>
            <th>성함</th>
            <th>주민등록번호</th>
            <th>계약년월일</th>
            <th>월급여액</th>
            <th>세전</th>
            <th>비고</th>
          </tr>
        </thead>
        <tbody>
          {threePadded.map((item, idx) => (
            <BusinessRow
              key={item?.id ?? `b-${idx}`}
              index={idx + 1}
              item={item ?? undefined}
              taxPre={item ? preTax(item) : 0}
            />
          ))}
          <tr className="payroll-print-sum">
            <td colSpan={4}>합 계</td>
            <td />
            <td className="text-right">{sumThree > 0 ? formatMoney(sumThree) : "-"}</td>
            <td />
          </tr>
        </tbody>
      </table>

      <p className="payroll-print-section-title">3. 일용직 (아르바이트)</p>
      <table className="payroll-print-table">
        <thead>
          <tr>
            <th>구분</th>
            <th>이름</th>
            <th>주민등록번호</th>
            <th>입사년월일</th>
            <th>지급금액</th>
            <th>세전</th>
            <th>근무일수</th>
            <th>비고</th>
          </tr>
        </thead>
        <tbody>
          {dailyPadded.map((item, idx) => (
            <DailyRow
              key={item?.id ?? `d-${idx}`}
              index={idx + 1}
              item={item ?? undefined}
              taxPre={item ? preTax(item) : 0}
            />
          ))}
          <tr className="payroll-print-sum">
            <td colSpan={4}>합 계</td>
            <td />
            <td className="text-right">{sumDaily > 0 ? formatMoney(sumDaily) : "-"}</td>
            <td />
            <td>-</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}