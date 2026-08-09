import Phaser from "phaser";
import type { KitchenSession } from "../core/kitchen/KitchenSession";
import { CHIP_MODULE_IDS } from "../core/kitchen/types";
import { modulesById } from "../data/modules";
import { emptyUpgradeEffects, type UpgradeEffects } from "../data/upgrades";
import {
  LINE_Y,
  MAP_W,
  MODULE_SPRITE,
  SHELF_X,
  type InteractTarget,
  type StationZone,
} from "./kitchenTypes";

export class StationZones {
  private zones: StationZone[] = [];
  private readonly zoneViews = new Map<string, Phaser.GameObjects.Container>();
  private readonly stationLamps = new Map<string, Phaser.GameObjects.Image>();
  private readonly slotAvailableCues = new Map<number, Phaser.GameObjects.Image>();
  private readonly ghostViews = new Map<string, Phaser.GameObjects.Image>();
  private utilityZoneKeys: string[] = [];
  private session: KitchenSession | undefined;
  private upgrades: UpgradeEffects = emptyUpgradeEffects();

  private produceSpark?: Phaser.GameObjects.Sprite;
  private produceReadyMark?: Phaser.GameObjects.Image;
  private produceProgressFrame?: Phaser.GameObjects.Image;
  private produceProgressFill?: Phaser.GameObjects.Image;
  private completeBadge?: Phaser.GameObjects.Image;
  private outputProductPop?: Phaser.GameObjects.Image;

  constructor(private readonly scene: Phaser.Scene) {}

  setSession(session: KitchenSession | undefined): void {
    this.session = session;
  }

  setUpgrades(effects: UpgradeEffects): void {
    this.upgrades = { ...effects };
  }

  getZones(): StationZone[] {
    return this.zones;
  }

  getZoneViews(): Map<string, Phaser.GameObjects.Container> {
    return this.zoneViews;
  }

  getGhostViews(): Map<string, Phaser.GameObjects.Image> {
    return this.ghostViews;
  }

  getSlotAvailableCues(): Map<number, Phaser.GameObjects.Image> {
    return this.slotAvailableCues;
  }

  getCompleteBadge(): Phaser.GameObjects.Image | undefined {
    return this.completeBadge;
  }

  getOutputProductPop(): Phaser.GameObjects.Image | undefined {
    return this.outputProductPop;
  }

  findZone(kind: InteractTarget["kind"]): StationZone | undefined {
    return this.zones.find((zone) => zone.target.kind === kind);
  }

  bodyIndex(target: InteractTarget): number {
    return target.kind === "shelf" || target.kind === "quick-shelf" ? 1 : 0;
  }

  labelIndex(target: InteractTarget): number {
    return target.kind === "shelf" || target.kind === "quick-shelf" ? 2 : 1;
  }

  stationTexture(target: InteractTarget): string {
    if (target.kind === "input") return "station-input";
    if (target.kind === "produce") return "station-produce-idle";
    if (target.kind === "output") return "station-output-empty";
    if (target.kind === "slot") return "station-slot";
    if (target.kind === "shelf" || target.kind === "quick-shelf") return "module-locked";
    if (target.kind === "analyzer" || target.kind === "order-analyzer") return "station-input";
    return "station-slot";
  }

  buildStations(): void {
    this.zones = [
      { target: { kind: "input" }, x: 200, y: LINE_Y, w: 100, h: 70, label: "입력기" },
      { target: { kind: "slot", index: 0 }, x: 310, y: LINE_Y, w: 78, h: 70, label: "슬롯1" },
      { target: { kind: "slot", index: 1 }, x: 410, y: LINE_Y, w: 78, h: 70, label: "슬롯2" },
      { target: { kind: "slot", index: 2 }, x: 510, y: LINE_Y, w: 78, h: 70, label: "슬롯3" },
      { target: { kind: "produce" }, x: 620, y: LINE_Y, w: 88, h: 70, label: "생산" },
      { target: { kind: "output" }, x: 750, y: LINE_Y, w: 100, h: 70, label: "출구" },
    ];

    const shelfModules = ["image-maker", "style-processor", "ban-list", "composition-planner", "sharpener", "quality-checker"];
    shelfModules.forEach((moduleId, index) => {
      this.zones.push({
        target: { kind: "shelf", moduleId },
        x: SHELF_X,
        y: 125 + index * 58,
        w: 96,
        h: 54,
        label: modulesById.get(moduleId)?.displayName ?? moduleId,
      });
    });

    for (const zone of this.zones) this.mountZoneView(zone);

    this.scene.add
      .text(MAP_W / 2, 20, "손님 카운터", {
        fontSize: "13px",
        color: "#3e2a18",
        backgroundColor: "#ffe9c4ee",
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(2);

    this.mountProduceOverlays();
    this.rebuildUtilityZones();
  }

  clearUtilityZones(): void {
    for (const key of this.utilityZoneKeys) {
      this.zoneViews.get(key)?.destroy(true);
      this.zoneViews.delete(key);
      this.stationLamps.get(key)?.destroy();
      this.stationLamps.delete(key);
      this.ghostViews.get(key)?.destroy();
      this.ghostViews.delete(key);
    }
    this.zones = this.zones.filter((zone) => !this.utilityZoneKeys.includes(JSON.stringify(zone.target)));
    this.utilityZoneKeys = [];
  }

  rebuildUtilityZones(): void {
    this.clearUtilityZones();
    const extras: StationZone[] = [];

    if (this.upgrades.hasChipShelf) {
      const unlocked = this.session?.getUnlockedModuleIds() ?? [...CHIP_MODULE_IDS];
      const quickIds = (CHIP_MODULE_IDS as readonly string[])
        .filter((id) => unlocked.includes(id))
        .slice(0, 3);
      quickIds.forEach((moduleId, index) => {
        extras.push({
          target: { kind: "quick-shelf", moduleId },
          x: 870,
          y: 140 + index * 78,
          w: 90,
          h: 56,
          label: `퀵·${modulesById.get(moduleId)?.displayName ?? moduleId}`,
        });
      });
    }

    if (this.upgrades.hasAnalyzer) {
      extras.push({
        target: { kind: "analyzer" },
        x: 870,
        y: 390,
        w: 90,
        h: 64,
        label: "분석기",
      });
    }

    if (this.upgrades.hasOrderAnalyzer) {
      extras.push({
        target: { kind: "order-analyzer" },
        x: 870,
        y: 470,
        w: 90,
        h: 64,
        label: "주문 분석",
      });
    }

    for (const zone of extras) {
      const key = JSON.stringify(zone.target);
      this.utilityZoneKeys.push(key);
      this.zones.push(zone);
      this.mountZoneView(zone);
    }
  }

  refreshStationLabels(): void {
    if (!this.session) return;
    const input = this.session.getInput();
    const slots = this.session.getSlots();
    const output = this.session.getOutput();
    const producing = this.session.isProducing();
    const progress = this.session.getProduceProgress();
    const progressPct = Math.floor(progress * 100);
    const canProduce = this.canProduceNow();

    for (const zone of this.zones) {
      const key = JSON.stringify(zone.target);
      const view = this.zoneViews.get(key);
      if (!view) continue;
      const body = view.list[this.bodyIndex(zone.target)] as Phaser.GameObjects.Image;
      const label = view.list[this.labelIndex(zone.target)] as Phaser.GameObjects.Text;
      const lamp = this.stationLamps.get(key);

      if (zone.target.kind === "input") {
        body.setTexture(input.order ? "station-input-filled" : "station-input");
        label.setText("입력기");
        lamp?.setTexture(input.order ? "status-lamp-on" : "status-lamp-off");
      }
      if (zone.target.kind === "slot") {
        const moduleId = slots[zone.target.index];
        const spriteKey = moduleId ? MODULE_SPRITE[moduleId] : undefined;
        body.setTexture(spriteKey ?? "station-slot");
        label.setText(moduleId ? (modulesById.get(moduleId)?.displayName ?? moduleId) : `슬롯${zone.target.index + 1}`);
        lamp?.setTexture(moduleId ? "status-lamp-on" : "status-lamp-off");
      }
      if (zone.target.kind === "produce") {
        if (producing) body.setTexture("station-produce-busy");
        else if (canProduce) body.setTexture("station-produce-done");
        else body.setTexture("station-produce-idle");
        label.setText(producing ? `생산 ${progressPct}%` : canProduce ? "READY" : "생산");
        lamp?.setTexture(producing ? "status-lamp-busy" : canProduce ? "status-lamp-ready" : "status-lamp-off");
        if (this.produceSpark) {
          this.produceSpark.setPosition(zone.x, zone.y - 42).setVisible(producing);
          if (producing) {
            if (this.produceSpark.anims.currentAnim?.key !== "produce-spark-play") {
              this.produceSpark.play("produce-spark-play", true);
            }
            body.setPosition(Math.sin(this.scene.time.now / 50) * 1.2, -4);
          } else {
            this.produceSpark.stop();
            this.produceSpark.setFrame(0);
            body.setPosition(0, -4);
          }
        }
        if (this.produceReadyMark) {
          const showReady = canProduce && !producing;
          this.produceReadyMark.setVisible(showReady);
          if (showReady) {
            this.produceReadyMark.setPosition(zone.x, zone.y - 48);
            this.produceReadyMark.setAlpha(0.7 + Math.sin(this.scene.time.now / 180) * 0.25);
          }
        }
        if (this.produceProgressFrame && this.produceProgressFill) {
          this.produceProgressFrame.setVisible(producing);
          this.produceProgressFill.setVisible(producing);
          if (producing) {
            this.produceProgressFrame.setPosition(zone.x, zone.y - 54);
            this.produceProgressFill.setPosition(zone.x - 36, zone.y - 54);
            this.produceProgressFill.setScale(2 * Math.max(0.05, progress), 2);
          }
        }
      }
      if (zone.target.kind === "output") {
        const ready = !!output.product;
        body.setTexture(ready ? "station-output-ready" : "station-output-empty");
        label.setText(ready ? "가져가기" : "출구");
        lamp?.setTexture(ready ? "status-lamp-ready" : "status-lamp-off");
        if (this.outputProductPop) {
          this.outputProductPop.setVisible(ready);
          if (ready) {
            const bob = Math.sin(this.scene.time.now / 220) * 3;
            this.outputProductPop.setPosition(zone.x, zone.y - 22 + bob).setAlpha(1);
          }
        }
      }
      if (zone.target.kind === "shelf" || zone.target.kind === "quick-shelf") {
        const unlocked = this.session.getUnlockedModuleIds().includes(zone.target.moduleId);
        const inStock = this.session.getShelfModuleIds().includes(zone.target.moduleId);
        const spriteKey = MODULE_SPRITE[zone.target.moduleId] ?? "module-locked";
        const prefix = zone.target.kind === "quick-shelf" ? "퀵·" : "";
        if (!unlocked) {
          body.setTexture("module-locked");
          body.setAlpha(0.55);
          label.setText("잠김");
        } else if (!inStock) {
          body.setTexture(spriteKey);
          body.setAlpha(0.28);
          label.setText(`${prefix}없음`);
        } else {
          body.setTexture(spriteKey);
          body.setAlpha(1);
          const def = modulesById.get(zone.target.moduleId);
          label.setText(`${prefix}${def?.displayName ?? zone.target.moduleId}`);
        }
      }
      if (zone.target.kind === "analyzer") {
        label.setText("분석기");
        lamp?.setTexture("status-lamp-ready");
      }
      if (zone.target.kind === "order-analyzer") {
        label.setText("주문 분석");
        lamp?.setTexture("status-lamp-ready");
      }
    }
  }

  private canProduceNow(): boolean {
    if (!this.session) return false;
    if (this.session.isProducing()) return false;
    if (this.session.getOutput().product) return false;
    if (!this.session.getInput().order) return false;
    return this.session.getSlots().includes("image-maker");
  }

  private mountZoneView(zone: StationZone): void {
    const key = JSON.stringify(zone.target);
    const isShelf = zone.target.kind === "shelf" || zone.target.kind === "quick-shelf";
    const scale = isShelf ? 1.9 : 2;
    const children: Phaser.GameObjects.GameObject[] = [];
    if (isShelf) {
      children.push(
        this.scene.add.image(0, 4, "station-module-shelf").setScale(zone.target.kind === "quick-shelf" ? 1.6 : 1.75),
      );
    }
    const body = this.scene.add.image(0, isShelf ? -6 : -4, this.stationTexture(zone.target)).setScale(scale);
    const text = this.scene.add
      .text(0, isShelf ? 30 : 40, zone.label, {
        fontSize: isShelf ? "9px" : "11px",
        color: "#3e2a18",
        align: "center",
        backgroundColor: "#ffe9c4ee",
        padding: { x: 3, y: 1 },
        wordWrap: { width: zone.w + 4 },
      })
      .setOrigin(0.5);
    children.push(body, text);
    const container = this.scene.add.container(zone.x, zone.y, children);
    container.setDepth(1);
    this.zoneViews.set(key, container);

    if (!isShelf) {
      const lamp = this.scene.add.image(zone.x + zone.w * 0.28, zone.y - 34, "status-lamp-off").setScale(2).setDepth(2);
      this.stationLamps.set(key, lamp);
      const ghost = this.scene.add.image(zone.x, zone.y - 50, "ghost-order").setScale(1.6).setVisible(false).setDepth(3);
      this.ghostViews.set(key, ghost);
    }
    if (zone.target.kind === "slot") {
      const cue = this.scene.add.image(zone.x, zone.y - 4, "slot-available").setScale(2.1).setVisible(false).setDepth(2);
      this.slotAvailableCues.set(zone.target.index, cue);
    }
  }

  private mountProduceOverlays(): void {
    const produceZone = this.zones.find((zone) => zone.target.kind === "produce");
    const outputZone = this.zones.find((zone) => zone.target.kind === "output");
    const produceX = produceZone?.x ?? 620;
    const produceY = produceZone?.y ?? LINE_Y;
    const outputX = outputZone?.x ?? 750;
    const outputY = outputZone?.y ?? LINE_Y;
    this.produceSpark = this.scene.add.sprite(produceX, produceY - 42, "produce-spark", 0).setScale(2).setVisible(false).setDepth(4);
    this.produceReadyMark = this.scene.add.image(produceX, produceY - 42, "fx-ready").setScale(2).setVisible(false).setDepth(4);
    this.produceProgressFrame = this.scene.add.image(produceX, produceY - 52, "progress-frame").setScale(2).setVisible(false).setDepth(4);
    this.produceProgressFill = this.scene.add.image(produceX - 24, produceY - 52, "progress-fill").setOrigin(0, 0.5).setScale(2).setVisible(false).setDepth(4.1);
    this.completeBadge = this.scene.add.image(produceX, produceY - 60, "complete-badge").setScale(1.6).setVisible(false).setDepth(8);
    this.outputProductPop = this.scene.add.image(outputX, outputY - 30, "item-product").setScale(1.8).setVisible(false).setDepth(4);
  }
}
