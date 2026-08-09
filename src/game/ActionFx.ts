import Phaser from "phaser";
import type { KitchenActionResult } from "../core/kitchen/types";
import type { InteractTarget } from "./kitchenTypes";

export type ActionFxHost = {
  getPlayer: () => Phaser.GameObjects.Container;
  getCarryIcon: () => Phaser.GameObjects.Image;
  getCounterBell: () => Phaser.GameObjects.Sprite | undefined;
  getCustomerView: (customerId: string) => Phaser.GameObjects.Container | undefined;
  getZoneView: (targetKey: string) => Phaser.GameObjects.Container | undefined;
  targetWorldPos: (target?: InteractTarget) => { x: number; y: number } | undefined;
};

/** Phaser action feedback driven by KitchenActionResult.fxKind (not message text). */
export class ActionFx {
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly host: ActionFxHost,
  ) {}

  spawnFx(key: string, x: number, y: number, scale = 2): void {
    if (!this.scene.textures.exists(key)) return;
    const fx = this.scene.add.image(x, y, key).setScale(scale).setDepth(8);
    this.scene.tweens.add({
      targets: fx,
      y: y - 16,
      alpha: 0,
      scaleX: scale * 1.35,
      scaleY: scale * 1.35,
      duration: 420,
      ease: "Sine.easeOut",
      onComplete: () => fx.destroy(),
    });
  }

  floatCreditText(x: number, y: number, text: string): void {
    const label = this.scene.add.text(x, y, text, {
      fontSize: "14px",
      color: "#b07a00",
      fontStyle: "bold",
      stroke: "#fff6df",
      strokeThickness: 3,
    }).setOrigin(0.5).setDepth(9);
    this.scene.tweens.add({
      targets: label,
      y: y - 28,
      alpha: 0,
      duration: 700,
      onComplete: () => label.destroy(),
    });
  }

  shakeAt(target: Phaser.GameObjects.Container | Phaser.GameObjects.Image, amplitude = 5): void {
    const originX = target.x;
    this.scene.tweens.add({
      targets: target,
      x: originX - amplitude,
      duration: 45,
      yoyo: true,
      repeat: 3,
      onComplete: () => { target.x = originX; },
    });
  }

  shakeTarget(target?: InteractTarget, amplitude = 5): void {
    if (!target) {
      this.shakeAt(this.host.getPlayer(), amplitude);
      return;
    }
    if (target.kind === "customer") {
      const view = this.host.getCustomerView(target.id);
      if (view) this.shakeAt(view, amplitude);
      return;
    }
    if (target.kind === "floor") return;
    const view = this.host.getZoneView(JSON.stringify(target));
    if (view) this.shakeAt(view, amplitude);
  }

  ringCounterBell(): void {
    const bell = this.host.getCounterBell();
    if (!bell) return;
    bell.play("counter-bell-ring", true);
    this.scene.tweens.add({
      targets: bell,
      scaleX: 2.3,
      scaleY: 1.7,
      duration: 90,
      yoyo: true,
      repeat: 2,
    });
  }

  playActionFeedback(result: KitchenActionResult, target?: InteractTarget): void {
    const player = this.host.getPlayer();
    const pos = this.host.targetWorldPos(target) ?? { x: player.x, y: player.y - 20 };
    const fxKind = result.fxKind
      ?? (result.delivered ? "deliver" : (!result.ok || result.tone === "error" ? "error" : "none"));

    if (!result.ok || result.tone === "error" || fxKind === "error") {
      if (result.message) {
        this.spawnFx("fx-error", pos.x, pos.y - 20, 1.8);
        this.shakeTarget(target);
      }
      return;
    }

    if (result.delivered || fxKind === "deliver") {
      this.spawnFx("fx-success", pos.x, pos.y - 28, 2.2);
      this.spawnFx("fx-sparkle", pos.x + 10, pos.y - 40, 1.6);
      if (result.delivered) {
        const label = `+${result.delivered.reward}C`;
        this.floatCreditText(pos.x, pos.y - 50, label);
        const view = this.host.getCustomerView(result.delivered.customerId);
        if (view) {
          this.scene.tweens.add({
            targets: view,
            y: view.y - 10,
            duration: 120,
            yoyo: true,
            ease: "Sine.easeOut",
          });
        }
      }
      return;
    }

    if (fxKind === "pickup") {
      this.spawnFx("fx-pickup", player.x, player.y - 28, 1.8);
      this.scene.tweens.add({
        targets: this.host.getCarryIcon(),
        scaleX: 1.55,
        scaleY: 1.55,
        duration: 90,
        yoyo: true,
      });
      return;
    }

    if (fxKind === "insert") {
      this.spawnFx("fx-insert", pos.x, pos.y - 18, 1.8);
      this.shakeTarget(target, 4);
      return;
    }

    if (fxKind === "produce-start") {
      this.spawnFx("fx-ready", pos.x, pos.y - 24, 1.8);
    }
  }
}
