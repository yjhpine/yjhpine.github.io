import Phaser from "phaser";
import type { Customer } from "../core/kitchen/types";
import { CUSTOMER_KINDS } from "./kitchenTypes";

export class CustomerViews {
  private readonly views = new Map<string, Phaser.GameObjects.Container>();
  private ghostViews: Map<string, Phaser.GameObjects.Image> | undefined;

  constructor(private readonly scene: Phaser.Scene) {}

  /** Shared with StationZones so customer delivery ghosts can be cleaned up. */
  setGhostViews(ghostViews: Map<string, Phaser.GameObjects.Image>): void {
    this.ghostViews = ghostViews;
  }

  getView(customerId: string): Phaser.GameObjects.Container | undefined {
    return this.views.get(customerId);
  }

  /** Iterate live customer containers (id → view). */
  entries(): IterableIterator<[string, Phaser.GameObjects.Container]> {
    return this.views.entries();
  }

  clear(): void {
    for (const [id, view] of this.views) {
      view.destroy(true);
      this.ghostViews?.get(`customer-${id}`)?.destroy();
      this.ghostViews?.delete(`customer-${id}`);
    }
    this.views.clear();
  }

  sync(customers: Customer[]): void {
    const live = new Set(customers.map((customer) => customer.id));
    for (const [id, view] of this.views) {
      if (!live.has(id)) {
        view.destroy(true);
        this.views.delete(id);
        this.ghostViews?.get(`customer-${id}`)?.destroy();
        this.ghostViews?.delete(`customer-${id}`);
      }
    }
    customers.forEach((customer, index) => {
      let view = this.views.get(customer.id);
      const x = 300 + index * 170;
      const y = 100;
      const kind = CUSTOMER_KINDS[index % CUSTOMER_KINDS.length]!;
      if (!view) {
        const sprite = this.scene.add.sprite(0, 10, `customer-${kind}-idle`, 0).setScale(2.2).setOrigin(0.5, 0.85);
        sprite.play(`customer-${kind}-idle-anim`, true);
        const promptBubble = this.createPromptBubble(customer.prompt);
        const barBg = this.scene.add.image(0, 34, "patience-frame").setScale(1.15);
        const barEmpty = this.scene.add.rectangle(0, 34, 48, 6, 0x5a4e44).setOrigin(0.5);
        const bar = this.scene.add.rectangle(-24, 34, 48, 6, 0x60ba6e).setOrigin(0, 0.5);
        const orderIcon = this.scene.add.image(18, -8, "order-icon-small").setScale(1.4);
        const sweat = this.scene.add.image(-18, -6, "customer-sweat").setScale(1.5).setVisible(false);
        view = this.scene.add.container(x, y, [sprite, promptBubble, barBg, barEmpty, bar, orderIcon, sweat]);
        view.setData("kind", kind);
        view.setDepth(3);
        this.views.set(customer.id, view);
      } else {
        view.setPosition(x, y);
      }
      const moodKind = (view.getData("kind") as (typeof CUSTOMER_KINDS)[number]) ?? kind;
      const promptBubble = view.list[1] as Phaser.GameObjects.Container;
      this.updatePromptBubble(promptBubble, customer.prompt, !customer.orderTaken);
      const bar = view.list[4] as Phaser.GameObjects.Rectangle;
      const orderIcon = view.list[5] as Phaser.GameObjects.Image;
      const sweat = view.list[6] as Phaser.GameObjects.Image;
      const sprite = view.list[0] as Phaser.GameObjects.Sprite;
      const ratio = customer.patience / customer.maxPatience;
      // Deplete from the right so the empty dark track reads as remaining wait time.
      const width = Math.max(1, 48 * ratio);
      bar.setSize(width, 6);
      bar.setPosition(-24, 34);
      if (ratio < 0.25) bar.setFillStyle(0xdc5454);
      else if (ratio < 0.5) bar.setFillStyle(0xf0b040);
      else bar.setFillStyle(0x60ba6e);
      // Pulse when critically low so decrease is noticeable.
      bar.setAlpha(ratio < 0.25 ? 0.65 + Math.sin(this.scene.time.now / 120) * 0.35 : 1);
      orderIcon.setVisible(!customer.orderTaken);
      if (!customer.orderTaken) orderIcon.y = -8 + Math.sin(this.scene.time.now / 250) * 2;
      sweat.setVisible(ratio < 0.35);
      const animKey = ratio < 0.35 ? `customer-${moodKind}-anxious-anim` : `customer-${moodKind}-idle-anim`;
      if (sprite.anims.currentAnim?.key !== animKey) sprite.play(animKey, true);
      sprite.x = ratio < 0.2 ? Math.sin(this.scene.time.now / 60) * 1.5 : 0;
    });
  }

  private createPromptBubble(prompt: string): Phaser.GameObjects.Container {
    const bg = this.scene.add.image(0, 0, "prompt-bubble").setScale(2.4, 1.2);
    const text = this.scene.add.text(0, -1, "", {
      fontFamily: "IBM Plex Sans KR, Pretendard, sans-serif",
      fontSize: "10px",
      color: "#3e2a18",
    }).setOrigin(0.5);
    const bubble = this.scene.add.container(0, -46, [bg, text]);
    this.updatePromptBubble(bubble, prompt, true);
    return bubble;
  }

  private updatePromptBubble(bubble: Phaser.GameObjects.Container, prompt: string, visible: boolean): void {
    const bg = bubble.list[0] as Phaser.GameObjects.Image;
    const text = bubble.list[1] as Phaser.GameObjects.Text;
    text.setText(shortPrompt(prompt));
    const width = Phaser.Math.Clamp(text.width + 18, 72, 160);
    bg.setDisplaySize(width, 22);
    bubble.setVisible(visible);
  }
}

function shortPrompt(prompt: string, maxChars = 20): string {
  const oneLine = prompt.replace(/\s+/g, " ").trim();
  if (oneLine.length <= maxChars) return oneLine;
  return `${oneLine.slice(0, Math.max(1, maxChars - 1))}…`;
}
