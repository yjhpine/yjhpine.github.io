import type { CarryItem } from "../core/kitchen/types";
import { modulesById } from "../data/modules";

export function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function carryLabel(carry: CarryItem): string {
  if (carry.kind === "none") return "손: 비움";
  if (carry.kind === "order") return "주문서 (X)";
  if (carry.kind === "moduleChip") return modulesById.get(carry.moduleId)?.displayName ?? "칩";
  return "폴라로이드 (X)";
}

export function carryIconSrc(carry: CarryItem): string | null {
  if (carry.kind === "order") return "/assets/art/items/item_order.png";
  if (carry.kind === "product") return "/assets/art/items/item_product.png";
  if (carry.kind === "moduleChip") return modulesById.get(carry.moduleId)?.iconKey ?? null;
  return null;
}

export function shell(): string {
  return `<main class="app-shell">
  <section id="menu-screen" class="menu-screen">
    <div class="brand-chip">MEOWDEL</div>
    <h1>Meowdel</h1>
    <p class="hero-copy">라운드마다 손님을 응대하고<br>VRAM을 아끼며 최적 파이프라인을 만드세요</p>
    <p id="menu-progress" class="menu-progress"></p>
    <div class="menu-actions">
      <button id="start-game" class="primary">새 게임 시작</button>
      <button id="continue-game" class="secondary">이어서 하기</button>
    </div>
    <p class="menu-note">WASD 이동 · Z 상호작용 · C 대시 · X 확인 · 업그레이드는 라운드 시작 전 준비 타임</p>
  </section>
  <section id="game-screen" class="game-screen is-hidden">
    <header class="topbar">
      <div>
        <span class="brand-chip small">MEOWDEL</span>
        <span id="order-step" class="order-step">1 / 7</span>
      </div>
      <div class="top-actions">
        <span id="credits" class="credits">0 C</span>
        <span id="waiting-count" class="factory-status">손님 0/3</span>
        <span id="vram-status" class="factory-status vram-status">VRAM 0/24</span>
        <span id="vram-preview" class="factory-status">이번 생산 0</span>
        <span id="carry-status" class="factory-status carry-status">
          <img id="carry-icon" class="carry-icon is-hidden" alt="" width="22" height="22" />
          <span id="carry-label">손: 비움</span>
        </span>
        <button id="reset-line" class="ghost">라인 비우기</button>
        <button id="clear-save" class="ghost danger">저장 초기화</button>
        <button id="back-to-menu" class="ghost">메뉴</button>
      </div>
    </header>
    <div class="game-layout kitchen-layout kitchen-layout--wide">
      <aside class="left-panel panel">
        <div class="panel-heading"><span>현재 라운드</span><small>해금 모듈 칩</small></div>
        <h2 id="order-title" class="side-title"></h2>
        <p id="order-request" class="side-copy"></p>
        <p id="tutorial-message" class="tutorial-message side-tutorial"></p>
        <ul id="shelf-guide" class="shelf-guide"></ul>
      </aside>
      <section class="factory-column">
        <div id="game-canvas" class="game-canvas" aria-label="주방 공장 공간"></div>
        <p class="canvas-help">WASD 이동 · Z 상호작용 · C 대시 · X 들여다보기 · 업그레이드는 준비 타임</p>
      </section>
    </div>
  </section>
  <div id="inspect-modal" class="inspect-modal is-hidden" role="dialog" aria-modal="true" aria-label="들여다보기">
    <div class="inspect-card">
      <button id="inspect-close" class="ghost inspect-close" type="button">닫기 (X)</button>
      <div id="inspect-body"></div>
    </div>
  </div>
  <div id="prep-modal" class="inspect-modal is-hidden" role="dialog" aria-modal="true" aria-label="준비 타임">
    <div class="inspect-card upgrade-shop-card prep-card">
      <p class="inspect-eyebrow">준비 타임</p>
      <h2>공장 업그레이드</h2>
      <p id="prep-round-title" class="prep-round-title"></p>
      <p id="prep-round-summary" class="prep-round-summary"></p>
      <p class="upgrade-shop-balance">보유 크레딧 <b id="prep-credits">0 C</b></p>
      <div id="prep-shop-list" class="upgrade-shop-list"></div>
      <button id="prep-start" class="primary next-round-btn" type="button">라운드 시작 →</button>
    </div>
  </div>
  <div id="analysis-modal" class="inspect-modal is-hidden" role="dialog" aria-modal="true" aria-label="분석기">
    <div class="inspect-card">
      <button id="analysis-close" class="ghost inspect-close" type="button">닫기 (Z)</button>
      <div id="analysis-body"></div>
    </div>
  </div>
  <div id="round-summary-modal" class="inspect-modal is-hidden" role="dialog" aria-modal="true" aria-label="라운드 정산">
    <div class="inspect-card">
      <button id="round-summary-close" class="ghost inspect-close" type="button">닫기</button>
      <div id="round-summary-body"></div>
      <button id="next-round" class="primary next-round-btn">준비 타임 →</button>
    </div>
  </div>
  <div id="unlock-tutorial" class="unlock-tutorial is-hidden" role="dialog" aria-modal="true" aria-label="새 모듈 해금">
    <div class="unlock-tutorial-card">
      <p class="inspect-eyebrow">새 모듈 해금</p>
      <h2>이번 라운드 새 칩</h2>
      <div id="unlock-tutorial-body" class="unlock-tutorial-body"></div>
      <button id="unlock-tutorial-ok" class="primary" type="button">알겠어요</button>
    </div>
  </div>
  <div id="toast" class="toast" role="status"></div>
</main>`;
}
