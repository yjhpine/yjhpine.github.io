import Phaser from "phaser";
import { KitchenSession } from "../core/kitchen/KitchenSession";
import type { KitchenActionResult } from "../core/kitchen/types";
import { emptyUpgradeEffects, type UpgradeEffects } from "../data/upgrades";
import { ActionFx } from "./ActionFx";
import { CustomerViews } from "./CustomerViews";
import { GameEventBus } from "./events/GameEventBus";
import {
  ART,
  CUE_RANGE,
  CUSTOMER_KINDS,
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_SPEED,
  INTERACT_RANGE,
  LINE_Y,
  MAP_H,
  MAP_W,
  MODULE_SPRITE,
  PLAYER_FRAME,
  PLAYER_SCALE,
  SHELF_X,
  SPEED,
  carrySpriteKey,
  type InteractTarget,
  type SceneEvents,
} from "./kitchenTypes";
import {
  carrySocketFor,
  facingUnit,
  resolveFacingDir,
  type FacingDir,
  type HandSide,
} from "./carrySocket";
import { StationZones } from "./StationZones";
import { TutorialGuide } from "./TutorialGuide";

export class KitchenScene extends Phaser.Scene {
  readonly eventBus = new GameEventBus<SceneEvents>();
  private session: KitchenSession | undefined;
  private inputBlocked: () => boolean = () => false;
  private readonly tutorialGuide = new TutorialGuide();
  private readonly stations = new StationZones(this);
  private readonly customers = new CustomerViews(this);
  private readonly actionFx = new ActionFx(this, {
    getPlayer: () => this.player,
    getCarryIcon: () => this.carryIcon,
    getCounterBell: () => this.counterBell,
    getCustomerView: (id) => this.customers.getView(id),
    getZoneView: (key) => this.stations.getZoneViews().get(key),
    targetWorldPos: (target) => this.targetWorldPos(target),
  });
  private player!: Phaser.GameObjects.Container;
  private playerSprite!: Phaser.GameObjects.Sprite;
  private carryIcon!: Phaser.GameObjects.Image;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyW!: Phaser.Input.Keyboard.Key;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyS!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private floorViews = new Map<string, Phaser.GameObjects.Container>();
  private highlight?: Phaser.GameObjects.Image;
  private softGlow?: Phaser.GameObjects.Image;
  private interactHint?: Phaser.GameObjects.Image;
  private guideArrow?: Phaser.GameObjects.Image;
  private counterBell?: Phaser.GameObjects.Sprite;
  private interactReady = true;
  /** Continuous facing used for movement / dash aim. */
  private facingX = 0;
  private facingY = -1;
  /** Discrete facing for carry sockets (stable while holding diagonals). */
  private facingDir: FacingDir = "up";
  /** Last left/right for sprite flip and up/down hand bias. */
  private handSide: HandSide = "left";
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDirX = 0;
  private dashDirY = -1;
  private isMoving = false;
  private currentAnimKey = "";
  private wasProducing = false;
  private upgrades: UpgradeEffects = emptyUpgradeEffects();

  constructor() {
    super("Kitchen");
    this.customers.setGhostViews(this.stations.getGhostViews());
  }

  preload(): void {
    const player = "/assets/characters/PlayerAnim";
    this.load.spritesheet("cat-idle", `${player}/Cat_Idle.png`, { frameWidth: PLAYER_FRAME, frameHeight: PLAYER_FRAME });
    this.load.spritesheet("cat-walk", `${player}/Cat_Walk.png`, { frameWidth: PLAYER_FRAME, frameHeight: PLAYER_FRAME });
    this.load.spritesheet("cat-handle-idle", `${player}/Cat_Handle_Idle.png`, { frameWidth: PLAYER_FRAME, frameHeight: PLAYER_FRAME });
    this.load.spritesheet("cat-handle-walk", `${player}/Cat_Handle_Walk.png`, { frameWidth: PLAYER_FRAME, frameHeight: PLAYER_FRAME });

    this.load.image("floor-tile", `${ART}/environment/floor_tile.png`);
    this.load.image("floor-dash", `${ART}/environment/floor_dash.png`);
    this.load.image("floor-flow", `${ART}/environment/floor_flow.png`);
    this.load.image("wall-rim", `${ART}/environment/wall_rim.png`);
    this.load.image("counter-desk", `${ART}/environment/counter_desk.png`);
    this.load.image("conveyor-belt", `${ART}/environment/conveyor_belt.png`);

    this.load.image("station-input", `${ART}/stations/station_input.png`);
    this.load.image("station-input-filled", `${ART}/stations/station_input_filled.png`);
    this.load.image("station-slot", `${ART}/stations/station_slot_empty.png`);
    this.load.image("station-produce-idle", `${ART}/stations/station_produce_idle.png`);
    this.load.image("station-produce-busy", `${ART}/stations/station_produce_busy.png`);
    this.load.image("station-produce-done", `${ART}/stations/station_produce_done.png`);
    this.load.image("station-output-empty", `${ART}/stations/station_output_empty.png`);
    this.load.image("station-output-ready", `${ART}/stations/station_output_ready.png`);
    this.load.image("station-module-shelf", `${ART}/stations/station_module_shelf.png`);

    this.load.image("item-order", `${ART}/items/item_order.png`);
    this.load.image("item-product", `${ART}/items/item_product.png`);
    this.load.image("item-shadow", `${ART}/items/item_shadow.png`);

    this.load.image("module-locked", `${ART}/modules/module_locked.png`);
    for (const [moduleId, key] of Object.entries(MODULE_SPRITE)) {
      const file = moduleId.replace(/-/g, "_");
      this.load.image(key, `${ART}/modules/module_${file}.png`);
    }

    for (const kind of CUSTOMER_KINDS) {
      this.load.spritesheet(`customer-${kind}-idle`, `${ART}/customers/customer_${kind}_idle.png`, {
        frameWidth: 32,
        frameHeight: 40,
      });
      this.load.spritesheet(`customer-${kind}-anxious`, `${ART}/customers/customer_${kind}_anxious.png`, {
        frameWidth: 32,
        frameHeight: 40,
      });
    }

    this.load.image("prompt-bubble", `${ART}/ui/prompt_bubble.png`);
    this.load.image("patience-frame", `${ART}/ui/patience_frame.png`);
    this.load.image("interact-hint", `${ART}/ui/keycap_z.png`);
    this.load.image("highlight-frame", `${ART}/ui/highlight_frame.png`);
    this.load.image("soft-glow", `${ART}/ui/soft_glow.png`);
    this.load.image("guide-arrow", `${ART}/ui/guide_arrow.png`);
    this.load.image("slot-available", `${ART}/ui/slot_available.png`);
    this.load.image("ghost-order", `${ART}/ui/ghost_order.png`);
    this.load.image("ghost-chip", `${ART}/ui/ghost_chip.png`);
    this.load.image("ghost-product", `${ART}/ui/ghost_product.png`);
    this.load.image("progress-frame", `${ART}/ui/progress_frame.png`);
    this.load.image("progress-fill", `${ART}/ui/progress_fill.png`);
    this.load.image("complete-badge", `${ART}/ui/complete_badge.png`);
    this.load.image("order-icon-small", `${ART}/ui/order_icon_small.png`);
    this.load.image("customer-sweat", `${ART}/ui/customer_sweat.png`);
    this.load.image("status-lamp-off", `${ART}/ui/status_lamp_off.png`);
    this.load.image("status-lamp-on", `${ART}/ui/status_lamp_on.png`);
    this.load.image("status-lamp-busy", `${ART}/ui/status_lamp_busy.png`);
    this.load.image("status-lamp-ready", `${ART}/ui/status_lamp_ready.png`);
    this.load.image("status-lamp-warn", `${ART}/ui/status_lamp_warn.png`);

    this.load.image("fx-pickup", `${ART}/effects/fx_pickup.png`);
    this.load.image("fx-insert", `${ART}/effects/fx_insert.png`);
    this.load.image("fx-complete", `${ART}/effects/fx_complete.png`);
    this.load.image("fx-success", `${ART}/effects/fx_success.png`);
    this.load.image("fx-error", `${ART}/effects/fx_error.png`);
    this.load.image("fx-ready", `${ART}/effects/fx_ready.png`);
    this.load.image("fx-sparkle", `${ART}/effects/fx_sparkle.png`);

    this.load.spritesheet("produce-spark", `${ART}/effects/produce_spark_sheet.png`, {
      frameWidth: 16,
      frameHeight: 16,
    });
    this.load.spritesheet("counter-bell", `${ART}/effects/counter_bell_sheet.png`, {
      frameWidth: 16,
      frameHeight: 16,
    });
  }

  create(): void {
    this.cameras.main.setBackgroundColor("#d6a86a");
    this.cameras.main.setBounds(0, 0, MAP_W, MAP_H);
    const pixelKeys = [
      "cat-idle", "cat-walk", "cat-handle-idle", "cat-handle-walk",
      "floor-tile", "floor-dash", "floor-flow", "wall-rim", "counter-desk", "conveyor-belt",
      "station-input", "station-input-filled", "station-slot",
      "station-produce-idle", "station-produce-busy", "station-produce-done",
      "station-output-empty", "station-output-ready", "station-module-shelf",
      "item-order", "item-product", "item-shadow", "module-locked",
      ...Object.values(MODULE_SPRITE),
      ...CUSTOMER_KINDS.flatMap((kind) => [`customer-${kind}-idle`, `customer-${kind}-anxious`]),
      "prompt-bubble", "patience-frame", "interact-hint", "highlight-frame",
      "soft-glow", "guide-arrow", "slot-available",
      "ghost-order", "ghost-chip", "ghost-product",
      "progress-frame", "progress-fill", "complete-badge",
      "order-icon-small", "customer-sweat",
      "status-lamp-off", "status-lamp-on", "status-lamp-busy", "status-lamp-ready", "status-lamp-warn",
      "fx-pickup", "fx-insert", "fx-complete", "fx-success", "fx-error", "fx-ready", "fx-sparkle",
      "produce-spark", "counter-bell",
    ];
    this.setNearestFilter(pixelKeys);
    this.drawFloor();
    this.stations.buildStations();
    this.createPlayerAnimations();
    this.createWorldAnimations();
    this.playerSprite = this.add.sprite(0, 0, "cat-idle", 0).setOrigin(0.5, 0.7);
    this.playerSprite.setScale(PLAYER_SCALE);
    this.playerSprite.setFlipX(false);
    this.carryIcon = this.add.image(18, -4, "item-order").setScale(1.25).setVisible(false);
    this.player = this.add.container(520, 280, [this.playerSprite, this.carryIcon]);
    this.player.setDepth(5);
    this.playPlayerAnim("player-idle");
    this.softGlow = this.add.image(0, 0, "soft-glow").setScale(2.2).setVisible(false).setDepth(0.5);
    this.highlight = this.add.image(0, 0, "highlight-frame").setScale(2.4).setVisible(false).setDepth(6);
    this.interactHint = this.add.image(0, 0, "interact-hint").setScale(1.5).setVisible(false).setDepth(7);
    this.guideArrow = this.add.image(0, 0, "guide-arrow").setScale(1.8).setVisible(false).setDepth(6.5);
    this.counterBell = this.add.sprite(MAP_W * 0.72, 70, "counter-bell", 0).setScale(2).setDepth(2);

    const keyboard = this.input.keyboard!;
    this.cursors = keyboard.createCursorKeys();
    this.keyW = keyboard.addKey("W");
    this.keyA = keyboard.addKey("A");
    this.keyS = keyboard.addKey("S");
    this.keyD = keyboard.addKey("D");
    keyboard.on("keydown-Z", () => { if (!this.isInputBlocked()) this.tryInteract(); });
    // X inspect is handled on window in UIController so close still works while paused.
    keyboard.on("keydown-C", () => { if (!this.isInputBlocked()) this.tryDash(); });

    this.game.events.emit("kitchen-ready", this);
  }

  private setNearestFilter(keys: string[]): void {
    for (const key of keys) {
      if (this.textures.exists(key)) this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
  }

  loadSession(session: KitchenSession): void {
    this.session = session;
    this.stations.setSession(session);
    this.wasProducing = false;
    this.applyUpgrades(session.getUpgradeEffects());
    this.tutorialGuide.reset(!!session.roundDefinition.isTutorial);
    this.player.setPosition(520, 280);
    this.stations.refreshStationLabels();
    this.customers.sync(session.getWaitingCustomers());
    this.syncFloorItems();
    this.syncCarryVisual();
    this.syncPlayerAnim();
    this.emitTutorialStep();
    this.eventBus.emit("sessionChanged", undefined);
  }

  /** UI overlays (modals) call this so kitchen input stops while blocked. */
  setInputBlocked(fn: () => boolean): void {
    this.inputBlocked = fn;
  }

  private isInputBlocked(): boolean {
    return this.inputBlocked();
  }

  /** Hot-apply purchased upgrades to movement / delay / utility stations. */
  applyUpgrades(effects: UpgradeEffects): void {
    this.upgrades = { ...effects };
    this.stations.setUpgrades(effects);
    this.session?.setUpgrades(effects);
    this.stations.rebuildUtilityZones();
    this.stations.refreshStationLabels();
  }

  getUpgradeEffects(): UpgradeEffects {
    return { ...this.upgrades };
  }

  getTutorialHint(): string | undefined {
    return this.tutorialGuide.isEnabled() ? this.tutorialGuide.getHint() : undefined;
  }

  /** Called when the player opens X inspect; advances the tutorial inspect-product step. */
  notifyTutorialInspect(): void {
    if (!this.session) return;
    if (this.tutorialGuide.onInspect(this.session)) this.emitTutorialStep();
  }

  getSession(): KitchenSession | undefined { return this.session; }

  update(_time: number, delta: number): void {
    if (!this.session) return;
    const dt = delta / 1000;
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (!this.isInputBlocked()) this.movePlayer(dt);
    for (const event of this.session.tick(dt)) this.handleSessionEvent(event);
    if (this.tutorialGuide.sync(this.session)) this.emitTutorialStep();
    this.customers.sync(this.session.getWaitingCustomers());
    this.syncFloorItems();
    this.stations.refreshStationLabels();
    this.syncCarryVisual();
    this.syncPlayerAnim();
    this.updateHighlight();
    this.updateCarryCues();
    this.updateGuideArrow();
    this.watchProductionTransitions();
  }

  private createPlayerAnimations(): void {
    if (this.anims.exists("player-idle")) return;
    this.anims.create({ key: "player-idle", frames: this.anims.generateFrameNumbers("cat-idle", { start: 0, end: 3 }), frameRate: 6, repeat: -1 });
    this.anims.create({ key: "player-walk", frames: this.anims.generateFrameNumbers("cat-walk", { start: 0, end: 1 }), frameRate: 8, repeat: -1 });
    this.anims.create({ key: "player-handle-idle", frames: this.anims.generateFrameNumbers("cat-handle-idle", { start: 0, end: 3 }), frameRate: 6, repeat: -1 });
    this.anims.create({ key: "player-handle-walk", frames: this.anims.generateFrameNumbers("cat-handle-walk", { start: 0, end: 1 }), frameRate: 8, repeat: -1 });
  }

  private createWorldAnimations(): void {
    if (!this.anims.exists("produce-spark-play")) {
      this.anims.create({
        key: "produce-spark-play",
        frames: this.anims.generateFrameNumbers("produce-spark", { start: 0, end: 3 }),
        frameRate: 10,
        repeat: -1,
      });
    }
    if (!this.anims.exists("counter-bell-ring")) {
      this.anims.create({
        key: "counter-bell-ring",
        frames: this.anims.generateFrameNumbers("counter-bell", { start: 0, end: 3 }),
        frameRate: 12,
        repeat: 2,
      });
    }
    for (const kind of CUSTOMER_KINDS) {
      for (const mood of ["idle", "anxious"] as const) {
        const key = `customer-${kind}-${mood}-anim`;
        if (this.anims.exists(key)) continue;
        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers(`customer-${kind}-${mood}`, { start: 0, end: 1 }),
          frameRate: mood === "anxious" ? 4 : 2,
          repeat: -1,
        });
      }
    }
  }

  private playPlayerAnim(key: string): void {
    if (this.currentAnimKey === key) return;
    this.currentAnimKey = key;
    this.playerSprite.play(key, true);
  }

  private syncPlayerAnim(): void {
    const carrying = !!this.session && this.session.getCarry().kind !== "none";
    const moving = this.isMoving || this.dashTimer > 0;
    if (carrying) this.playPlayerAnim(moving ? "player-handle-walk" : "player-handle-idle");
    else this.playPlayerAnim(moving ? "player-walk" : "player-idle");
    this.playerSprite.setFlipX(this.handSide === "right");
  }

  private applyFacing(x: number, y: number): void {
    this.facingX = x;
    this.facingY = y;
    this.facingDir = resolveFacingDir(x, y, this.facingDir);
    if (this.facingDir === "left" || this.facingDir === "right") {
      this.handSide = this.facingDir;
    }
  }

  private tryDash(): void {
    if (!this.session || this.isInputBlocked() || this.dashCooldown > 0 || this.dashTimer > 0) return;
    const input = this.readMoveInput();
    if (input.x !== 0 || input.y !== 0) {
      const len = Math.hypot(input.x, input.y);
      this.dashDirX = input.x / len;
      this.dashDirY = input.y / len;
      this.applyFacing(this.dashDirX, this.dashDirY);
    } else {
      const unit = facingUnit(this.facingDir);
      this.dashDirX = unit.x;
      this.dashDirY = unit.y;
      this.facingX = unit.x;
      this.facingY = unit.y;
    }
    this.dashTimer = DASH_DURATION;
    this.dashCooldown = DASH_COOLDOWN;
    this.tweens.add({
      targets: this.player,
      scaleX: 1.12,
      scaleY: 0.9,
      duration: 80,
      yoyo: true,
    });
  }

  private readMoveInput(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.cursors.left.isDown || this.keyA.isDown) x -= 1;
    if (this.cursors.right.isDown || this.keyD.isDown) x += 1;
    if (this.cursors.up.isDown || this.keyW.isDown) y -= 1;
    if (this.cursors.down.isDown || this.keyS.isDown) y += 1;
    return { x, y };
  }

  private movePlayer(dt: number): void {
    let vx = 0;
    let vy = 0;
    this.isMoving = false;
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      vx = this.dashDirX * DASH_SPEED * dt;
      vy = this.dashDirY * DASH_SPEED * dt;
      this.isMoving = true;
    } else {
      const input = this.readMoveInput();
      if (input.x === 0 && input.y === 0) return;
      const len = Math.hypot(input.x, input.y);
      this.applyFacing(input.x / len, input.y / len);
      const speed = SPEED * (1 + this.upgrades.moveSpeedBonus);
      vx = this.facingX * speed * dt;
      vy = this.facingY * speed * dt;
      this.isMoving = true;
    }
    let nx = Phaser.Math.Clamp(this.player.x + vx, 40, MAP_W - 40);
    let ny = Phaser.Math.Clamp(this.player.y + vy, 100, MAP_H - 40);
    for (const zone of this.stations.getZones()) {
      if (zone.target.kind === "customer" || zone.target.kind === "shelf" || zone.target.kind === "quick-shelf") continue;
      const near = Math.abs(nx - zone.x) < zone.w / 2 + 16 && Math.abs(ny - zone.y) < zone.h / 2 + 16;
      if (near) {
        const pushX = nx - zone.x;
        const pushY = ny - zone.y;
        if (Math.abs(pushX) > Math.abs(pushY)) nx = zone.x + Math.sign(pushX || 1) * (zone.w / 2 + 16);
        else ny = zone.y + Math.sign(pushY || 1) * (zone.h / 2 + 16);
      }
    }
    this.player.setPosition(nx, ny);
  }

  private tryInteract(): void {
    if (!this.session || this.isInputBlocked() || !this.interactReady) return;
    this.interactReady = false;
    const delay = Math.max(40, 120 * (1 - this.upgrades.interactDelayReduction));
    this.time.delayedCall(delay, () => { this.interactReady = true; });
    const carry = this.session.getCarry();
    const target = this.nearestTarget({ includeFloor: carry.kind === "none" });
    let result: KitchenActionResult;
    if (target) {
      if (this.tutorialGuide.isActive() && !this.tutorialGuide.matchesTarget(this.session, target)) {
        this.eventBus.emit("notice", { message: this.tutorialGuide.getHint(), tone: "info" });
        return;
      }
      result = this.applyInteraction(target);
    } else if (carry.kind !== "none") {
      if (this.tutorialGuide.blockDrop()) {
        this.eventBus.emit("notice", { message: this.tutorialGuide.getHint(), tone: "info" });
        return;
      }
      const drop = facingUnit(this.facingDir);
      const dropX = Phaser.Math.Clamp(this.player.x + drop.x * 28, 40, MAP_W - 40);
      const dropY = Phaser.Math.Clamp(this.player.y + drop.y * 28, 100, MAP_H - 40);
      result = this.session.dropToFloor(dropX, dropY);
    } else {
      // Nothing nearby and empty hands: no error FX (only wrong-target interactions react).
      return;
    }
    if (this.tutorialGuide.onAfterAction(result, this.session)) this.emitTutorialStep();
    this.actionFx.playActionFeedback(result, target);
    this.handleSessionEvent(result);
    this.syncFloorItems();
    this.eventBus.emit("sessionChanged", undefined);
  }

  private emitTutorialStep(): void {
    if (!this.tutorialGuide.isEnabled()) return;
    this.eventBus.emit("tutorialStep", {
      step: this.tutorialGuide.getStep(),
      hint: this.tutorialGuide.getHint(),
      active: this.tutorialGuide.isActive(),
    });
  }

  private applyInteraction(target: InteractTarget): KitchenActionResult {
    const session = this.session!;
    switch (target.kind) {
      case "customer": {
        const carry = session.getCarry();
        if (carry.kind === "product") {
          const result = session.deliverToCustomer(target.id);
          if (result.delivered) this.actionFx.ringCounterBell();
          return result;
        }
        const result = session.pickUpFromCustomer(target.id);
        if (result.tone !== "error") this.actionFx.ringCounterBell();
        return result;
      }
      case "input": return session.interactInput();
      case "produce": return session.startProduce();
      case "output": return session.interactOutput();
      case "slot": return session.interactSlot(target.index);
      case "shelf": return session.pickUpFromShelf(target.moduleId);
      case "quick-shelf": return session.pickUpFromShelf(target.moduleId);
      case "floor": return session.pickUpFromFloor(target.id);
      case "analyzer": {
        const carry = session.getCarry();
        if (carry.kind !== "product") {
          return { ok: false, tone: "error", message: "완성 이미지를 든 채로 분석하세요." };
        }
        this.eventBus.emit("productAnalysis", undefined);
        return { ok: true, tone: "info", message: "분석 결과를 표시합니다." };
      }
      case "order-analyzer": {
        const carry = session.getCarry();
        if (carry.kind !== "order") {
          return { ok: false, tone: "error", message: "주문서를 든 채로 분석하세요." };
        }
        this.eventBus.emit("orderAnalysis", undefined);
        return { ok: true, tone: "info", message: "주문 조건을 표시합니다." };
      }
    }
  }

  private handleSessionEvent(event: KitchenActionResult): void {
    if (event.message) this.eventBus.emit("notice", { message: event.message, tone: event.tone });
    if (event.delivered) this.eventBus.emit("delivered", event.delivered);
    if (event.leftCustomerId) this.eventBus.emit("customerLeft", event.leftCustomerId);
    if (event.roundFinished) this.eventBus.emit("roundFinished", event.roundFinished);
  }

  private watchProductionTransitions(): void {
    if (!this.session) return;
    const producing = this.session.isProducing();
    const hasProduct = !!this.session.getOutput().product;
    if (this.wasProducing && !producing && hasProduct) {
      const out = this.stations.findZone("output");
      const produce = this.stations.findZone("produce");
      const outputProductPop = this.stations.getOutputProductPop();
      const completeBadge = this.stations.getCompleteBadge();
      if (out) {
        this.actionFx.spawnFx("fx-complete", out.x, out.y - 30, 2.6);
        this.actionFx.spawnFx("fx-sparkle", out.x, out.y - 44, 2);
        if (outputProductPop) {
          outputProductPop.setPosition(out.x, out.y - 18).setVisible(true).setScale(1.4).setAlpha(1);
          this.tweens.add({
            targets: outputProductPop,
            y: out.y - 28,
            scaleX: 2,
            scaleY: 2,
            duration: 220,
            yoyo: true,
            repeat: 1,
            ease: "Back.easeOut",
          });
        }
      }
      if (produce && completeBadge) {
        completeBadge.setPosition(produce.x, produce.y - 56).setVisible(true).setAlpha(1).setScale(1.4);
        this.tweens.add({
          targets: completeBadge,
          y: produce.y - 72,
          alpha: 0,
          scale: 1.8,
          duration: 900,
          ease: "Sine.easeOut",
          onComplete: () => completeBadge.setVisible(false),
        });
      }
    }
    this.wasProducing = producing;
  }

  private nearestTarget(options: { includeFloor?: boolean } = {}): InteractTarget | undefined {
    const includeFloor = options.includeFloor ?? true;
    let best: { target: InteractTarget; dist: number } | undefined;
    for (const zone of this.stations.getZones()) {
      if (zone.target.kind === "shelf" || zone.target.kind === "quick-shelf") {
        if (!this.session?.getShelfModuleIds().includes(zone.target.moduleId)) continue;
      }
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, zone.x, zone.y);
      if (dist > INTERACT_RANGE) continue;
      if (!best || dist < best.dist) best = { target: zone.target, dist };
    }
    for (const [id, view] of this.customers.entries()) {
      const customer = this.session?.getCustomers().find((item) => item.id === id);
      if (!customer || customer.state !== "waiting") continue;
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, view.x, view.y);
      if (dist > INTERACT_RANGE) continue;
      if (!best || dist < best.dist) best = { target: { kind: "customer", id }, dist };
    }
    if (includeFloor && this.session) {
      for (const item of this.session.getFloorItems()) {
        const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, item.x, item.y);
        if (dist > INTERACT_RANGE) continue;
        if (!best || dist < best.dist) best = { target: { kind: "floor", id: item.id }, dist };
      }
    }
    return best?.target;
  }

  private targetWorldPos(target?: InteractTarget): { x: number; y: number } | undefined {
    if (!target) return undefined;
    if (target.kind === "customer") {
      const view = this.customers.getView(target.id);
      return view ? { x: view.x, y: view.y } : undefined;
    }
    if (target.kind === "floor") {
      const item = this.session?.getFloorItems().find((entry) => entry.id === target.id);
      return item ? { x: item.x, y: item.y } : undefined;
    }
    const zone = this.stations.getZones().find((item) => JSON.stringify(item.target) === JSON.stringify(target));
    return zone ? { x: zone.x, y: zone.y } : undefined;
  }

  private updateHighlight(): void {
    const carry = this.session?.getCarry();
    let target = this.nearestTarget({ includeFloor: !carry || carry.kind === "none" });
    if (target && this.session && this.tutorialGuide.isActive() && !this.tutorialGuide.matchesTarget(this.session, target)) {
      target = undefined;
    }
    if (!target || !this.highlight || !this.interactHint || !this.softGlow) {
      this.highlight?.setVisible(false);
      this.interactHint?.setVisible(false);
      this.softGlow?.setVisible(false);
      return;
    }
    const pos = this.targetWorldPos(target);
    if (!pos) {
      this.highlight.setVisible(false);
      this.interactHint.setVisible(false);
      this.softGlow.setVisible(false);
      return;
    }
    let scale = 2.4;
    if (target.kind === "customer") scale = 2.8;
    else if (target.kind === "floor") scale = 1.6;
    else if (target.kind === "shelf" || target.kind === "quick-shelf") scale = 2.2;
    else scale = 2.6;
    const bob = Math.sin(this.time.now / 220) * 3;
    this.softGlow.setPosition(pos.x, pos.y + 8).setScale(scale * 0.95).setVisible(true).setAlpha(0.85);
    this.highlight.setPosition(pos.x, pos.y).setScale(scale).setVisible(true);
    this.interactHint.setPosition(pos.x, pos.y - 44 + bob).setVisible(true);
  }

  private updateCarryCues(): void {
    if (!this.session) return;
    const carry = this.session.getCarry();
    const slots = this.session.getSlots();
    const input = this.session.getInput();
    const near = (x: number, y: number) => Phaser.Math.Distance.Between(this.player.x, this.player.y, x, y) < CUE_RANGE;
    const zones = this.stations.getZones();
    const zoneViews = this.stations.getZoneViews();
    const ghostViews = this.stations.getGhostViews();
    const slotAvailableCues = this.stations.getSlotAvailableCues();

    for (const [index, cue] of slotAvailableCues) {
      const empty = !slots[index];
      const zone = zones.find((item) => item.target.kind === "slot" && item.target.index === index);
      const show = carry.kind === "moduleChip" && empty && !!zone && near(zone.x, zone.y);
      cue.setVisible(show);
      if (show) cue.setAlpha(0.55 + Math.sin(this.time.now / 220) * 0.2);
    }

    for (const zone of zones) {
      const key = JSON.stringify(zone.target);
      const ghost = ghostViews.get(key);
      if (ghost) ghost.setVisible(false);
      const view = zoneViews.get(key);
      if (!view) continue;
      const body = view.list[this.stations.bodyIndex(zone.target)] as Phaser.GameObjects.Image;
      body.clearTint();

      if (carry.kind === "order" && zone.target.kind === "input" && !input.order && near(zone.x, zone.y)) {
        body.setTint(0xfff2b0);
        if (ghost) {
          ghost.setTexture("ghost-order").setVisible(true);
          ghost.y = zone.y - 52 + Math.sin(this.time.now / 240) * 2;
        }
      } else if (carry.kind === "moduleChip" && zone.target.kind === "slot" && !slots[zone.target.index] && near(zone.x, zone.y)) {
        body.setTint(0xc8fff0);
        if (ghost) {
          ghost.setTexture("ghost-chip").setVisible(true);
          ghost.y = zone.y - 48 + Math.sin(this.time.now / 240) * 2;
        }
      } else if (carry.kind === "product" && zone.target.kind === "output") {
        // output is pickup, not insert
      }
    }

    if (carry.kind === "product") {
      for (const [id, view] of this.customers.entries()) {
        const customer = this.session.getCustomers().find((item) => item.id === id);
        const match = !!customer && customer.state === "waiting" && customer.id === carry.customerId;
        const sprite = view.list[0] as Phaser.GameObjects.Sprite;
        if (match && near(view.x, view.y)) {
          sprite.setTint(0xfff0b0);
          const ghostKey = `customer-${id}`;
          let ghost = ghostViews.get(ghostKey);
          if (!ghost) {
            ghost = this.add.image(view.x, view.y - 58, "ghost-product").setScale(1.6).setDepth(4);
            ghostViews.set(ghostKey, ghost);
          }
          ghost.setPosition(view.x, view.y - 58 + Math.sin(this.time.now / 240) * 2).setVisible(true);
        } else {
          sprite.clearTint();
          ghostViews.get(`customer-${id}`)?.setVisible(false);
        }
      }
    } else {
      for (const [id, view] of this.customers.entries()) {
        (view.list[0] as Phaser.GameObjects.Sprite).clearTint();
        ghostViews.get(`customer-${id}`)?.setVisible(false);
      }
    }
  }

  private updateGuideArrow(): void {
    if (!this.session || !this.guideArrow) return;
    const tip = this.nextGuidePoint();
    if (!tip) {
      this.guideArrow.setVisible(false);
      return;
    }
    const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, tip.x, tip.y);
    if (dist < INTERACT_RANGE * 0.85) {
      this.guideArrow.setVisible(false);
      return;
    }
    const bob = Math.sin(this.time.now / 260) * 3;
    this.guideArrow.setPosition(tip.x, tip.y - 58 + bob).setVisible(true).setAlpha(0.9);
  }

  private nextGuidePoint(): { x: number; y: number } | undefined {
    if (!this.session) return undefined;
    if (this.tutorialGuide.isEnabled()) {
      return this.tutorialGuidePoint();
    }
    const carry = this.session.getCarry();
    const input = this.session.getInput();
    const slots = this.session.getSlots();
    const output = this.session.getOutput();
    const producing = this.session.isProducing();
    const waiting = this.session.getWaitingCustomers();

    if (carry.kind === "product") {
      const customer = waiting.find((item) => item.id === carry.customerId);
      const view = customer ? this.customers.getView(customer.id) : undefined;
      return view ? { x: view.x, y: view.y } : undefined;
    }
    if (output.product && carry.kind === "none") return this.stations.findZone("output");
    if (producing) return this.stations.findZone("produce");
    if (this.canProduceNow()) return this.stations.findZone("produce");
    if (carry.kind === "moduleChip") {
      return this.stations.getZones().find((zone) => zone.target.kind === "slot" && !slots[zone.target.index]);
    }
    if (carry.kind === "order" && !input.order) return this.stations.findZone("input");
    if (carry.kind === "none" && input.order && !slots.includes("image-maker")) {
      return this.stations.getZones().find((zone) => zone.target.kind === "shelf" && zone.target.moduleId === "image-maker");
    }
    if (carry.kind === "none") {
      const customer = waiting.find((item) => !item.orderTaken);
      const view = customer ? this.customers.getView(customer.id) : undefined;
      if (view) return { x: view.x, y: view.y };
    }
    return undefined;
  }

  private tutorialGuidePoint(): { x: number; y: number } | undefined {
    if (!this.session || !this.tutorialGuide.isActive()) return undefined;
    const allowed = this.tutorialGuide.allowedTarget(this.session);
    const zones = this.stations.getZones();
    if (!allowed) {
      // wait-output: point at produce/output while waiting
      if (this.tutorialGuide.getStep() === "wait-output") {
        return this.stations.findZone("output")
          ?? this.stations.findZone("produce");
      }
      // inspect-product: point at the player holding the image
      if (this.tutorialGuide.getStep() === "inspect-product") {
        return { x: this.player.x, y: this.player.y - 40 };
      }
      return undefined;
    }
    if (allowed.kind === "customer") {
      const id = allowed.id ?? this.session.getWaitingCustomers()[0]?.id;
      const view = id ? this.customers.getView(id) : undefined;
      return view ? { x: view.x, y: view.y } : undefined;
    }
    if (allowed.kind === "shelf") {
      return zones.find((zone) => zone.target.kind === "shelf" && zone.target.moduleId === allowed.moduleId);
    }
    if (allowed.kind === "slot") {
      const slots = this.session.getSlots();
      if (allowed.index !== undefined) {
        const preferred = zones.find((zone) => zone.target.kind === "slot" && zone.target.index === allowed.index);
        if (preferred) return preferred;
      }
      return zones.find((zone) => zone.target.kind === "slot" && !slots[zone.target.index]);
    }
    return zones.find((zone) => zone.target.kind === allowed.kind);
  }

  private canProduceNow(): boolean {
    if (!this.session) return false;
    if (this.session.isProducing()) return false;
    if (this.session.getOutput().product) return false;
    if (!this.session.getInput().order) return false;
    return this.session.getSlots().includes("image-maker");
  }

  private syncFloorItems(): void {
    if (!this.session) return;
    const items = this.session.getFloorItems();
    const live = new Set(items.map((item) => item.id));
    for (const [id, view] of this.floorViews) {
      if (!live.has(id)) { view.destroy(true); this.floorViews.delete(id); }
    }
    for (const item of items) {
      let view = this.floorViews.get(item.id);
      const key = carrySpriteKey(item.item);
      const near = Phaser.Math.Distance.Between(this.player.x, this.player.y, item.x, item.y) < INTERACT_RANGE + 20;
      if (!view) {
        const shadow = this.add.image(0, 10, "item-shadow").setScale(2).setAlpha(0.85);
        const icon = this.add.image(0, 0, key).setScale(1.5);
        view = this.add.container(item.x, item.y, [shadow, icon]);
        view.setDepth(1);
        this.floorViews.set(item.id, view);
        this.tweens.add({
          targets: icon,
          y: -3,
          duration: 700,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
      } else {
        view.setPosition(item.x, item.y);
        const icon = view.list[1] as Phaser.GameObjects.Image;
        if (icon.texture.key !== key) icon.setTexture(key);
        icon.setTint(near ? 0xfff4c8 : 0xffffff);
      }
    }
  }

  private syncCarryVisual(): void {
    if (!this.session) return;
    const carry = this.session.getCarry();
    if (carry.kind === "none") {
      this.carryIcon.setVisible(false);
      return;
    }
    this.carryIcon.setTexture(carrySpriteKey(carry)).setVisible(true);
    this.carryIcon.setScale(1.25);

    const socket = carrySocketFor(this.facingDir, this.handSide);
    this.carryIcon.setPosition(socket.x, socket.y);
    if (socket.behind) this.player.sendToBack(this.carryIcon);
    else this.player.bringToTop(this.carryIcon);
    // Sprite must stay above the icon when icon is behind; container order is list order.
    if (socket.behind) this.player.bringToTop(this.playerSprite);
  }

  private drawFloor(): void {
    this.add.tileSprite(0, 0, MAP_W, MAP_H, "floor-tile").setOrigin(0, 0).setDepth(-20);
    this.add.tileSprite(0, 0, MAP_W, 28, "wall-rim").setOrigin(0, 0).setDepth(-19);
    this.add.tileSprite(0, MAP_H - 28, MAP_W, 28, "wall-rim").setOrigin(0, 0).setDepth(-19);
    this.add.tileSprite(MAP_W / 2 + 40, 78, 780, 34, "counter-desk").setOrigin(0.5).setDepth(-18);
    // Production line along the former bottom-shelf row; modules occupy the left column.
    this.add.tileSprite(475, LINE_Y, 640, 52, "conveyor-belt").setOrigin(0.5).setDepth(-17);
    this.add.tileSprite(475, MAP_H - 36, 760, 32, "counter-desk").setOrigin(0.5).setDepth(-18);
    // Left shelf rail.
    this.add.tileSprite(SHELF_X, 300, 40, 420, "counter-desk").setOrigin(0.5).setDepth(-18);

    for (const x of [220, 310, 410, 510, 610, 720]) {
      this.add.image(x, LINE_Y + 28, "floor-dash").setScale(1.4).setAlpha(0.4).setDepth(-16.5);
    }
    this.add.image(680, LINE_Y + 28, "floor-flow").setScale(1.4).setAlpha(0.45).setDepth(-16.5);
    this.add.image(360, 260, "floor-dash").setScale(1.2).setAlpha(0.25).setAngle(90).setDepth(-16.5);
  }
}
