import Phaser from "phaser";
import { KitchenSession } from "../core/kitchen/KitchenSession";
import { RoundScoreService, type RoundScoreBreakdown } from "../core/kitchen/RoundScoreService";
import type { RoundStats } from "../core/kitchen/types";
import { SaveService } from "../core/save/SaveService";
import { ProgressionService } from "../core/progression/ProgressionService";
import { modulesById } from "../data/modules";
import { ordersById } from "../data/orders";
import { rounds, roundsById } from "../data/rounds";
import { REPLAY_CREDIT_FACTOR } from "../data/economy";
import type { UpgradeId } from "../data/upgrades";
import { KitchenScene } from "../game/KitchenScene";
import { orderAnalysisRows, productAnalysisRows } from "./analysisView";
import { activateNextRoundForPrep } from "./prepFlow";
import { isUiBlockingOverlay } from "./overlayGate";
import { renderPrepShop } from "./prepShopView";
import { applyRoundSummary } from "./roundSummaryView";
import { renderPreview } from "./renderPreview";
import { carryIconSrc, carryLabel, escapeHtml, shell } from "./shellHtml";

export class UIController {
  private readonly saveService = new SaveService();
  private readonly scorer = new RoundScoreService();
  private progression: ProgressionService;
  private scene: KitchenScene | undefined;
  private session: KitchenSession | undefined;
  private inspectOpen = false;
  private roundSummaryOpen = false;
  private unlockTutorialOpen = false;
  private prepOpen = false;
  private analysisOpen = false;
  private pendingUnlockModuleIds: string[] = [];

  constructor(private readonly root: HTMLElement) {
    this.progression = this.saveService.load();
    this.root.innerHTML = shell();
    this.bindDom();
    this.renderMenu();
  }

  attachGame(game: Phaser.Game): void {
    game.events.on("kitchen-ready", (scene: KitchenScene) => this.attachScene(scene));
    const existing = game.scene.getScene("Kitchen") as KitchenScene | undefined;
    if (existing?.sys.isActive()) this.attachScene(existing);
  }

  attachScene(scene: KitchenScene): void {
    if (this.scene === scene) return;
    this.scene = scene;
    scene.setInputBlocked(() => this.isBlockingOverlay());
    scene.eventBus.on("notice", ({ message, tone }) => this.showNotice(message, tone));
    scene.eventBus.on("sessionChanged", () => {
      this.renderHud();
      if (this.inspectOpen) this.renderInspect();
    });
    scene.eventBus.on("delivered", (payload) => this.onDelivered(payload));
    scene.eventBus.on("customerLeft", () => this.renderHud());
    scene.eventBus.on("inspectToggle", () => this.toggleInspect());
    scene.eventBus.on("roundFinished", (stats) => this.onRoundFinished(stats));
    scene.eventBus.on("tutorialStep", ({ hint, active }) => this.onTutorialStep(hint, active));
    scene.eventBus.on("productAnalysis", () => this.openProductAnalysis());
    scene.eventBus.on("orderAnalysis", () => this.openOrderAnalysis());
  }

  isBlockingOverlay(): boolean {
    return isUiBlockingOverlay({
      inspectOpen: this.inspectOpen,
      roundSummaryOpen: this.roundSummaryOpen,
      unlockTutorialOpen: this.unlockTutorialOpen,
      prepOpen: this.prepOpen,
      analysisOpen: this.analysisOpen,
    });
  }

  private bindDom(): void {
    this.byId<HTMLButtonElement>("start-game").addEventListener("click", () => {
      if (!window.confirm("새 게임을 시작할까요? 현재 저장(크레딧·업그레이드·라운드 진행)이 초기화됩니다.")) return;
      this.startRound(true);
    });
    this.byId<HTMLButtonElement>("continue-game").addEventListener("click", () => this.openPrep());
    this.byId<HTMLButtonElement>("next-round").addEventListener("click", () => this.advanceToPrep());
    this.byId<HTMLButtonElement>("clear-save").addEventListener("click", () => this.clearSave());
    this.byId<HTMLButtonElement>("back-to-menu").addEventListener("click", () => this.showMenu());
    this.byId<HTMLButtonElement>("reset-line").addEventListener("click", () => {
      this.session?.resetLine();
      this.closeInspect();
      this.renderHud();
      this.showNotice("생산 라인을 비웠습니다.", "info");
    });
    this.byId<HTMLButtonElement>("inspect-close").addEventListener("click", () => this.closeInspect());
    this.byId("inspect-modal").addEventListener("click", (event) => {
      if (event.target === this.byId("inspect-modal")) this.closeInspect();
    });
    this.byId<HTMLButtonElement>("round-summary-close").addEventListener("click", () => this.closeRoundSummary());
    this.byId<HTMLButtonElement>("unlock-tutorial-ok").addEventListener("click", () => this.closeUnlockTutorial(true));
    this.byId<HTMLButtonElement>("prep-start").addEventListener("click", () => this.confirmPrepStart());
    this.byId("prep-shop-list").addEventListener("click", (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-upgrade-id]");
      if (!button) return;
      this.purchaseUpgrade(button.dataset.upgradeId as UpgradeId);
    });
    this.byId<HTMLButtonElement>("analysis-close").addEventListener("click", () => this.closeAnalysis());
    this.byId("analysis-modal").addEventListener("click", (event) => {
      if (event.target === this.byId("analysis-modal")) this.closeAnalysis();
    });
    window.addEventListener("keydown", (event) => this.onGlobalKeyDown(event));
  }

  private onGlobalKeyDown(event: KeyboardEvent): void {
    if (event.repeat) return;
    const isZ = event.code === "KeyZ" || event.key === "z" || event.key === "Z";
    const isX = event.code === "KeyX" || event.key === "x" || event.key === "X";

    // Analysis close: scene may be paused, so Phaser keys do not fire.
    if (isZ && this.analysisOpen) {
      event.preventDefault();
      this.closeAnalysis();
      return;
    }

    // Inspect open/close via window so X still works while the kitchen scene is paused.
    if (isX) {
      event.preventDefault();
      this.toggleInspect();
    }
  }

  private startRound(fresh: boolean): void {
    if (!this.scene) { this.showNotice("주방 화면을 준비하고 있습니다.", "info"); return; }
    if (fresh) {
      this.progression = ProgressionService.createDefault();
      this.saveService.save(this.progression);
    }
    this.session = new KitchenSession(
      this.progression.currentRoundId,
      this.progression.unlockedModuleIds,
      undefined,
      this.progression.upgradeEffects,
    );
    this.closeInspect();
    this.closeRoundSummary();
    this.closeUnlockTutorial(false);
    this.closePrep(false);
    this.closeAnalysis();
    this.scene.loadSession(this.session);
    this.byId("menu-screen").classList.add("is-hidden");
    this.byId("game-screen").classList.remove("is-hidden");
    this.scene.scale.refresh();
    this.renderRoundInfo();
    this.renderHud();
    if (this.session?.roundDefinition.isTutorial) {
      // Guided round uses step banners; skip the blocking unlock modal.
      const pending = this.progression.pendingModuleTutorials();
      if (pending.length > 0) {
        this.progression.markModulesIntroduced(pending);
        this.saveService.save(this.progression);
      }
      const hint = this.scene.getTutorialHint();
      if (hint) this.syncTutorialMessage(hint);
    } else {
      this.maybeShowUnlockTutorial();
    }
  }

  private onTutorialStep(hint: string, active: boolean): void {
    if (!this.session?.roundDefinition.isTutorial) return;
    this.syncTutorialMessage(hint);
    if (!active && hint.includes("완료")) {
      this.showNotice("튜토리얼 완료! 본 라운드로 넘어갑니다.", "success");
    }
  }

  private syncTutorialMessage(hint: string): void {
    this.byId("tutorial-message").innerHTML = `
      <img class="tutorial-flow" src="/assets/art/ui/tutorial_flow.png" alt="" width="128" height="40" />
      <span>${escapeHtml(hint)}</span>`;
  }

  private renderMenu(): void {
    const completed = this.progression.snapshot.completedRoundIds.length;
    this.byId("menu-progress").textContent = completed
      ? `${completed}개 라운드를 완료했습니다. VRAM을 아끼며 이어서 응대하세요.`
      : "라운드마다 손님이 오고, 생산마다 VRAM이 닳습니다. 최적 파이프라인으로 높은 점수를 노리세요.";
    this.byId<HTMLButtonElement>("continue-game").hidden = completed === 0;
  }

  private renderRoundInfo(): void {
    const round = this.session?.roundDefinition ?? roundsById.get(this.progression.currentRoundId)!;
    this.byId("order-title").textContent = round.title;
    this.byId("order-request").textContent = `목표 손님 ${round.targetCustomers}명 · VRAM 예산 ${round.vramBudget}`;
    this.byId("tutorial-message").innerHTML = `
      <img class="tutorial-flow" src="/assets/art/ui/tutorial_flow.png" alt="" width="128" height="40" />
      <span>${escapeHtml(round.tutorial)}</span>`;
    this.byId("order-step").textContent = `${rounds.findIndex((item) => item.id === round.id) + 1} / ${rounds.length}`;
    this.byId("shelf-guide").innerHTML = round.availableModuleIds.map((moduleId) => {
      const definition = modulesById.get(moduleId)!;
      return `<li><img class="chip-icon" src="${definition.iconKey}" alt="" width="28" height="28" /><b>${definition.displayName}</b><small>VRAM ${definition.vramCost} · ${definition.description}</small></li>`;
    }).join("");
  }

  private renderHud(): void {
    if (!this.session) return;
    const stats = this.session.getStats();
    const carry = this.session.getCarry();
    const over = stats.vramUsed > stats.vramBudget;
    this.byId("credits").textContent = `${this.progression.credits} C`;
    this.byId("waiting-count").textContent = `손님 ${stats.resolvedCustomers}/${stats.targetCustomers}`;
    this.byId("vram-status").textContent = `VRAM ${stats.vramUsed}/${stats.vramBudget}`;
    this.byId("vram-status").classList.toggle("is-over", over);
    const carryIcon = this.byId<HTMLImageElement>("carry-icon");
    const carryLabelEl = this.byId("carry-label");
    const iconSrc = carryIconSrc(carry);
    if (iconSrc) {
      carryIcon.src = iconSrc;
      carryIcon.classList.remove("is-hidden");
    } else {
      carryIcon.removeAttribute("src");
      carryIcon.classList.add("is-hidden");
    }
    carryLabelEl.textContent = carryLabel(carry);
    const preview = this.session.getSlotVramPreview();
    this.byId("vram-preview").textContent = preview ? `이번 생산 ${preview}` : "이번 생산 0";
  }

  private maybeShowUnlockTutorial(): void {
    const pending = this.progression.pendingModuleTutorials();
    if (pending.length === 0) return;
    this.pendingUnlockModuleIds = pending;
    this.unlockTutorialOpen = true;
    this.byId("unlock-tutorial-body").innerHTML = pending.map((moduleId) => {
      const definition = modulesById.get(moduleId);
      if (!definition) return "";
      return `<article class="unlock-item">
        <img class="unlock-item-icon" src="${definition.iconKey}" alt="" width="40" height="40" aria-hidden="true" />
        <div>
          <b>${escapeHtml(definition.displayName)}</b>
          <p>${escapeHtml(definition.unlockTutorial)}</p>
          <small>VRAM ${definition.vramCost} · 왼쪽 선반에서 집어 슬롯에 꽂으세요</small>
        </div>
      </article>`;
    }).join("");
    this.byId("unlock-tutorial").classList.remove("is-hidden");
    this.byId("game-screen").classList.add("is-tutorial-locked");
    // Pause kitchen so customers/patience/input wait until the player confirms.
    this.scene?.scene.pause();
  }

  private closeUnlockTutorial(markSeen: boolean): void {
    if (markSeen && this.pendingUnlockModuleIds.length > 0) {
      this.progression.markModulesIntroduced(this.pendingUnlockModuleIds);
      this.saveService.save(this.progression);
    }
    this.pendingUnlockModuleIds = [];
    this.unlockTutorialOpen = false;
    this.byId("unlock-tutorial").classList.add("is-hidden");
    this.byId("unlock-tutorial-body").innerHTML = "";
    this.byId("game-screen").classList.remove("is-tutorial-locked");
    this.resumeSceneIfIdle();
  }

  private toggleInspect(): void {
    if (this.roundSummaryOpen || this.unlockTutorialOpen || this.prepOpen || this.analysisOpen) return;
    if (this.inspectOpen) {
      this.closeInspect();
      return;
    }
    if (!this.session) return;
    const carry = this.session.getCarry();
    if (carry.kind !== "order" && carry.kind !== "product") {
      this.showNotice("프롬프트나 이미지를 들고 있을 때 X로 확인할 수 있습니다.", "info");
      return;
    }
    this.inspectOpen = true;
    this.renderInspect();
    this.byId("inspect-modal").classList.remove("is-hidden");
    this.scene?.scene.pause();
    if (carry.kind === "product") this.scene?.notifyTutorialInspect();
  }

  private closeInspect(): void {
    this.inspectOpen = false;
    this.byId("inspect-modal").classList.add("is-hidden");
    this.byId("inspect-body").innerHTML = "";
    this.resumeSceneIfIdle();
  }

  private renderInspect(): void {
    if (!this.session) return;
    const carry = this.session.getCarry();
    const body = this.byId("inspect-body");
    if (carry.kind === "order") {
      body.innerHTML = `
        <p class="inspect-eyebrow">손님 프롬프트</p>
        <h2>주문서 확인</h2>
        <blockquote class="inspect-prompt">“${escapeHtml(carry.prompt)}”</blockquote>
        <p class="inspect-hint">필요한 칩만 꽂아 VRAM을 아끼세요. · X로 닫기</p>`;
      return;
    }
    if (carry.kind === "product") {
      const passed = carry.evaluation.passed;
      body.innerHTML = `
        <p class="inspect-eyebrow">들고 있는 이미지</p>
        <h2>결과 확인</h2>
        <blockquote class="inspect-prompt">요청: “${escapeHtml(carry.prompt)}”</blockquote>
        ${renderPreview(carry.result)}
        <div class="result-summary ${passed ? "success" : "failure"}">
          <b>${passed ? "조건 충족" : "조건 미달"}</b>
          <span>${escapeHtml(carry.evaluation.summary)}</span>
        </div>
        <p class="inspect-hint">이 생산 VRAM ${carry.vramSpend} · X로 닫기</p>`;
      bindPreviewPhotoFallbacks(body);
      return;
    }
    this.closeInspect();
  }

  private onDelivered(payload: {
    reward: number;
    passed: boolean;
    breakdown?: { success: number; perfect: number; patience: number; total: number };
  }): void {
    this.closeInspect();
    this.progression.addCredits(payload.reward);
    this.saveService.save(this.progression);
    this.renderHud();
    if (payload.breakdown && payload.passed) {
      const parts = [
        `성공 +${payload.breakdown.success}`,
        payload.breakdown.perfect ? `통과 보너스 +${payload.breakdown.perfect}` : null,
        payload.breakdown.patience ? `인내심 +${payload.breakdown.patience}` : null,
      ].filter(Boolean);
      this.showNotice(`납품 보상 ${parts.join(" · ")} = +${payload.breakdown.total}C`, "success");
    }
  }

  private openPrep(): void {
    if (!this.scene) { this.showNotice("주방 화면을 준비하고 있습니다.", "info"); return; }
    this.closeInspect();
    this.closeAnalysis();
    this.closeRoundSummary();
    this.closeUnlockTutorial(false);
    this.prepOpen = true;
    this.byId("menu-screen").classList.add("is-hidden");
    this.byId("game-screen").classList.remove("is-hidden");
    this.scene.scale.refresh();
    this.renderPrep();
    this.byId("prep-modal").classList.remove("is-hidden");
    if (this.scene.scene.isActive() && !this.scene.scene.isPaused()) this.scene.scene.pause();
  }

  private closePrep(resumeScene: boolean): void {
    this.prepOpen = false;
    this.byId("prep-modal").classList.add("is-hidden");
    if (resumeScene) this.resumeSceneIfIdle();
  }

  private renderPrep(): void {
    renderPrepShop({
      roundTitle: this.byId("prep-round-title"),
      roundSummary: this.byId("prep-round-summary"),
      credits: this.byId("prep-credits"),
      shopList: this.byId("prep-shop-list"),
    }, this.progression);
  }

  private purchaseUpgrade(id: UpgradeId): void {
    const result = this.progression.purchaseUpgrade(id);
    if (!result.ok) {
      this.showNotice(result.reason, "error");
      return;
    }
    this.saveService.save(this.progression);
    this.renderPrep();
    const name = this.progression.shopCatalog().find((row) => row.id === id)?.displayName ?? id;
    this.showNotice(`${name} 업그레이드 완료 (−${result.spent}C)`, "success");
  }

  private confirmPrepStart(): void {
    this.closePrep(false);
    if (this.scene?.scene.isPaused()) this.scene.scene.resume();
    this.startRound(false);
  }

  private openProductAnalysis(): void {
    if (this.analysisOpen) {
      this.closeAnalysis();
      return;
    }
    if (!this.session) return;
    const carry = this.session.getCarry();
    if (carry.kind !== "product") return;
    const rows = productAnalysisRows(carry.orderId, carry.result);
    this.openAnalysis("결과 분석", "칩 이름은 표시되지 않습니다. Z로 닫기", rows, carry.prompt);
  }

  private openOrderAnalysis(): void {
    if (this.analysisOpen) {
      this.closeAnalysis();
      return;
    }
    if (!this.session) return;
    const carry = this.session.getCarry();
    if (carry.kind !== "order") return;
    const order = ordersById.get(carry.orderId);
    if (!order) return;
    const rows = orderAnalysisRows(order);
    this.openAnalysis("주문 분석", "칩 이름은 비공개입니다. Z로 닫기", rows, carry.prompt);
  }

  private openAnalysis(title: string, hint: string, rows: Array<{ label: string; matched?: boolean; detail: string }>, prompt: string): void {
    this.closeInspect();
    this.closePrep(false);
    this.analysisOpen = true;
    this.byId("analysis-body").innerHTML = `
      <p class="inspect-eyebrow">분석기</p>
      <h2>${escapeHtml(title)}</h2>
      <blockquote class="inspect-prompt">“${escapeHtml(prompt)}”</blockquote>
      <ul class="analysis-list">
        ${rows.map((row) => {
          const badge = row.matched === undefined
            ? ""
            : `<em class="${row.matched ? "ok" : "bad"}">${row.matched ? "일치" : "불일치"}</em>`;
          return `<li><span>${escapeHtml(row.label)}</span><b>${escapeHtml(row.detail)}</b>${badge}</li>`;
        }).join("")}
      </ul>
      <p class="inspect-hint">${escapeHtml(hint)}</p>`;
    this.byId("analysis-modal").classList.remove("is-hidden");
    this.scene?.scene.pause();
  }

  private closeAnalysis(): void {
    this.analysisOpen = false;
    this.byId("analysis-modal").classList.add("is-hidden");
    this.byId("analysis-body").innerHTML = "";
    this.resumeSceneIfIdle();
  }

  private onRoundFinished(stats: RoundStats): void {
    this.closeInspect();
    const round = roundsById.get(stats.roundId)!;
    const score = this.scorer.score(stats, round.baseReward);
    if (!this.progression.isComplete(stats.roundId)) {
      this.progression.completeActiveRound(score.total, score.creditReward);
    } else {
      this.progression.recordBestScore(stats.roundId, score.total);
      this.progression.addCredits(Math.floor(score.creditReward * REPLAY_CREDIT_FACTOR));
    }
    this.saveService.save(this.progression);
    this.renderMenu();
    this.showRoundSummary(stats, score);
  }

  private showRoundSummary(stats: RoundStats, score: RoundScoreBreakdown): void {
    this.roundSummaryOpen = true;
    applyRoundSummary({
      body: this.byId("round-summary-body"),
      nextButton: this.byId<HTMLButtonElement>("next-round"),
      modal: this.byId("round-summary-modal"),
    }, stats, score, this.progression.nextRoundId());
    this.scene?.scene.pause();
  }

  private closeRoundSummary(): void {
    this.roundSummaryOpen = false;
    this.byId("round-summary-modal").classList.add("is-hidden");
    this.resumeSceneIfIdle();
  }

  /** Resume kitchen only when no pause-owning overlay remains open. */
  private resumeSceneIfIdle(): void {
    if (!this.scene?.scene.isPaused()) return;
    if (this.unlockTutorialOpen || this.prepOpen || this.analysisOpen || this.roundSummaryOpen || this.inspectOpen) {
      return;
    }
    this.scene.scene.resume();
  }

  private advanceToPrep(): void {
    const next = activateNextRoundForPrep(this.progression);
    if (!next) {
      this.showNotice("모든 라운드를 완료했습니다!", "success");
      this.closeRoundSummary();
      return;
    }
    this.saveService.save(this.progression);
    this.closeRoundSummary();
    this.openPrep();
  }

  private clearSave(): void {
    if (!window.confirm("저장을 초기화할까요? 크레딧·업그레이드·라운드 진행이 모두 지워집니다.")) return;
    this.saveService.clear();
    this.progression = ProgressionService.createDefault();
    this.session = undefined;
    this.closeInspect();
    this.closeRoundSummary();
    this.closeUnlockTutorial(false);
    this.closePrep(false);
    this.closeAnalysis();
    this.showMenu();
    this.renderMenu();
  }

  private showMenu(): void {
    this.closeInspect();
    this.closeRoundSummary();
    this.closeUnlockTutorial(false);
    this.closePrep(false);
    this.closeAnalysis();
    this.byId("game-screen").classList.add("is-hidden");
    this.byId("menu-screen").classList.remove("is-hidden");
  }

  private showNotice(message: string, tone: "error" | "info" | "success" = "info"): void {
    const notice = this.byId("toast");
    notice.textContent = message;
    notice.className = `toast is-visible ${tone}`;
    window.setTimeout(() => notice.classList.remove("is-visible"), 2800);
  }

  private byId<T extends HTMLElement = HTMLElement>(id: string): T {
    return this.root.querySelector<T>(`#${id}`)!;
  }
}

function bindPreviewPhotoFallbacks(root: HTMLElement): void {
  root.querySelectorAll<HTMLImageElement>("img.preview-photo[data-fallback]").forEach((img) => {
    const frame = img.closest(".preview");
    const showProcedural = () => {
      img.classList.add("is-missing");
      frame?.classList.add("preview--procedural-fallback");
    };
    img.addEventListener("error", showProcedural, { once: true });
    if (img.complete && img.naturalWidth === 0) showProcedural();
  });
}
