/** 급여대장 하단 — 3.3% 월급제 연장·일할 계산 기준 (시스템과 동일). */
export function PayrollOvertimeFormulaNote({ className = "" }: { className?: string }) {
  return (
    <aside
      className={`payroll-overtime-formula rounded-panel border border-line bg-paper/80 px-3 py-2 text-[0.75rem] leading-relaxed text-muted ${className}`}
    >
      <p className="font-semibold text-ink">초과시간·시급 계산 참고 (사업소득 3.3% 월급제)</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4">
        <li>
          <strong className="text-foreground">주 5일</strong> 연장시급 = 월급 ÷{" "}
          <span className="font-mono">252</span> → 추가수당 = 연장시급 × 추가근무시간
        </li>
        <li>
          <strong className="text-foreground">주 6일</strong> 연장시급 = 월급 ÷{" "}
          <span className="font-mono">260</span> → 추가수당 = 연장시급 × 추가근무시간
        </li>
        <li>
          <strong className="text-foreground">만근</strong> 세전 = 월급 + (연장시급 × 추가근무)
        </li>
        <li>
          <strong className="text-foreground">일할</strong> 기본급 = (월급 ÷ 당월 평일수) × 근무일 + (연장시급 ×
          추가근무)
        </li>
        <li>
          <strong className="text-foreground">시급제</strong> 세전 = 시급 × 실근무 + (시급 × 추가근무)
        </li>
      </ul>
      <p className="mt-1 text-[0.7rem]">
        평일 실근무 집계 시 휴게 <span className="font-mono">1시간 30분</span> 차감 (스케줄 저장값과 동일). 초과시간 =
        실근무합 − (근무일 × 10). 4대보험 정직원·일용직은 별도 규정.
      </p>
    </aside>
  );
}