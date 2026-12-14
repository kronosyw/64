"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import {
  buildPayrollLedgerUrl,
  payrollShareTitle,
  sharePayrollViaKakao,
  type PayrollShareTarget,
} from "@/lib/payroll-share";

export function PayrollShareButtons({ target }: { target: PayrollShareTarget }) {
  const [hint, setHint] = useState("");
  const url = buildPayrollLedgerUrl(target);
  const title = payrollShareTitle(target);

  function flash(text: string) {
    setHint(text);
    window.setTimeout(() => setHint(""), 3500);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      flash("바로가기 링크를 복사했습니다.");
    } catch {
      flash("복사에 실패했습니다. 주소창의 링크를 길게 눌러 복사해 주세요.");
    }
  }

  async function kakaoShare() {
    try {
      const result = await sharePayrollViaKakao(target);
      if (result === "native") flash("공유 창을 열었습니다.");
      else if (result === "clipboard") {
        flash("제목과 링크를 복사했습니다. 카톡 채팅에 붙여넣기 해 주세요.");
      }
    } catch {
      flash("공유할 수 없습니다. 「링크 복사」 후 카톡에 붙여넣기 해 주세요.");
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => void copyLink()} title={url}>
          링크 복사
        </Button>
        <Button
          type="button"
          variant="gold"
          size="sm"
          onClick={() => void kakaoShare()}
          aria-label={`${title} 카카오톡 공유`}
        >
          카톡 공유
        </Button>
      </div>
      {hint ? (
        <p className="desk-message desk-message-ok max-w-sm text-right text-xs">{hint}</p>
      ) : null}
    </div>
  );
}