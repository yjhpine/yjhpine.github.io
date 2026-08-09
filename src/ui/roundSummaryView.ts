import type { RoundScoreBreakdown } from "../core/kitchen/RoundScoreService";
import type { RoundStats } from "../core/kitchen/types";
import { roundsById } from "../data/rounds";

export interface RoundSummaryDom {
  body: HTMLElement;
  nextButton: HTMLButtonElement;
  modal: HTMLElement;
}

export function renderRoundSummaryHtml(
  stats: RoundStats,
  score: RoundScoreBreakdown,
  nextRoundId: string | undefined,
): { bodyHtml: string; nextLabel: string; nextHidden: boolean } {
  const isTutorial = !!roundsById.get(stats.roundId)?.isTutorial;
  if (isTutorial) {
    return {
      bodyHtml: `
        <p class="inspect-eyebrow">튜토리얼</p>
        <h2>튜토리얼 완료!</h2>
        <p class="inspect-hint">조작을 익혔습니다. 본 라운드에서 손님을 응대해 보세요.</p>
        <div class="result-summary success"><b>보상 +${score.creditReward} 크레딧</b><span>다음으로 라운드 1이 열립니다.</span></div>`,
      nextLabel: nextRoundId ? "준비 타임 →" : "완료",
      nextHidden: !nextRoundId,
    };
  }
  return {
    bodyHtml: `
      <p class="inspect-eyebrow">라운드 정산</p>
      <h2>등급 ${score.grade} · ${score.total}점</h2>
      <ul class="score-list">
        <li><span>납품 성공</span><b>${stats.passedDeliveries}/${stats.targetCustomers}</b><em>+${score.deliveryScore}</em></li>
        <li><span>VRAM 효율</span><b>${stats.vramUsed} / 이상적 ${score.idealVram}</b><em>+${score.efficiencyScore}</em></li>
        <li><span>이탈 방어</span><b>이탈 ${stats.leftCustomers}</b><em>+${score.retentionScore}</em></li>
        <li><span>예산 준수</span><b>${stats.vramUsed}/${stats.vramBudget}${score.overBudget ? ` (초과 ${score.overBudget})` : ""}</b><em>+${score.budgetScore}</em></li>
      </ul>
      <div class="result-summary success"><b>보상 +${score.creditReward} 크레딧</b><span>최적 파이프라인일수록 VRAM 효율 점수가 올라갑니다.</span></div>`,
    nextLabel: nextRoundId ? "준비 타임 →" : "모든 라운드 완료",
    nextHidden: !nextRoundId,
  };
}

export function applyRoundSummary(dom: RoundSummaryDom, stats: RoundStats, score: RoundScoreBreakdown, nextRoundId: string | undefined): void {
  const rendered = renderRoundSummaryHtml(stats, score, nextRoundId);
  dom.body.innerHTML = rendered.bodyHtml;
  dom.nextButton.hidden = rendered.nextHidden;
  dom.nextButton.textContent = rendered.nextLabel;
  dom.modal.classList.remove("is-hidden");
}
