import type { ProgressionService } from "../core/progression/ProgressionService";
import { roundsById } from "../data/rounds";
import { escapeHtml } from "./shellHtml";

export interface PrepShopDom {
  roundTitle: HTMLElement;
  roundSummary: HTMLElement;
  credits: HTMLElement;
  shopList: HTMLElement;
}

/** Fill prep-shop DOM from progression (orchestration/pause stays in UIController). */
export function renderPrepShop(dom: PrepShopDom, progression: ProgressionService): void {
  const round = roundsById.get(progression.currentRoundId)!;
  dom.roundTitle.textContent = round.title;
  dom.roundSummary.textContent =
    `목표 손님 ${round.targetCustomers}명 · VRAM 예산 ${round.vramBudget}`;
  dom.credits.textContent = `${progression.credits} C`;
  dom.shopList.innerHTML = progression.shopCatalog().map((row) => {
    const levelText = row.maxLevel > 1 ? `Lv.${row.level}/${row.maxLevel}` : (row.level >= 1 ? "보유" : "미보유");
    let action = "";
    if (row.level >= row.maxLevel) {
      action = `<button class="secondary" type="button" disabled>최대 레벨</button>`;
    } else {
      const canAfford = (row.nextPrice ?? 0) <= progression.credits;
      action = `<button class="primary" type="button" data-upgrade-id="${row.id}" ${canAfford ? "" : "disabled"}>${row.nextPrice} C</button>`;
    }
    return `<article class="upgrade-row">
      <div>
        <b>${escapeHtml(row.displayName)} <small>${levelText}</small></b>
        <p>${escapeHtml(row.description)}</p>
      </div>
      ${action}
    </article>`;
  }).join("");
}
