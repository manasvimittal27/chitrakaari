/**
 * The studio's main toolbar, derived from the kit: Fill, Brush, Watercolour, Line pattern, Stamps,
 * Pattern, Eraser (only what the kit enables). Everything else (Pencil, Gold, other brushes, the
 * eyedropper, sizes, sound) lives behind "More", so the bar stays calm and fits 360 px.
 */
import type { BrushPreset, StyleKit } from "@/lib/rekha/style/kit";

import type { Tool, ToolSettings } from "./controller";

export type ToolbarId = "fill" | "brush" | "wash" | "hatch" | "stamp" | "pattern" | "eraser";

export interface ToolbarItem {
  id: ToolbarId;
  tool: Tool;
  /** Brush preset this item selects (brush and watercolour). */
  brush?: string;
  key: string;
}

type KitTools = Pick<StyleKit, "enabledTools" | "brushes" | "motifs" | "patterns" | "hatches">;

export const washBrush = (kit: Pick<StyleKit, "brushes">): BrushPreset | undefined =>
  kit.brushes.find((b) => b.material === "wash");

/** The everyday brush: "soft" when the kit has one, else "round", else the first paint brush. */
export function mainBrush(kit: Pick<StyleKit, "brushes">): BrushPreset {
  const paint = kit.brushes.filter((b) => (b.material ?? "paint") === "paint");
  return (
    paint.find((b) => b.id === "soft") ??
    paint.find((b) => b.id === "round") ??
    paint[0] ??
    kit.brushes[0]!
  );
}

export function toolbarFor(kit: KitTools): ToolbarItem[] {
  const on = (t: string) => (kit.enabledTools as readonly string[]).includes(t);
  const items: ToolbarItem[] = [];
  if (on("fill")) items.push({ id: "fill", tool: "fill", key: "f" });
  if (on("brush")) items.push({ id: "brush", tool: "brush", brush: mainBrush(kit).id, key: "b" });
  const wash = washBrush(kit);
  if (on("brush") && wash) items.push({ id: "wash", tool: "brush", brush: wash.id, key: "w" });
  if (on("hatch") && kit.hatches?.length) items.push({ id: "hatch", tool: "hatch", key: "h" });
  if (on("stamp") && kit.motifs.length) items.push({ id: "stamp", tool: "stamp", key: "s" });
  if (on("pattern") && kit.patterns.length)
    items.push({ id: "pattern", tool: "pattern", key: "p" });
  if (on("eraser")) items.push({ id: "eraser", tool: "eraser", key: "e" });
  return items;
}

/** Which toolbar item is lit for the current settings (null: a "More" tool is in use). */
export function activeItem(items: readonly ToolbarItem[], s: ToolSettings): ToolbarId | null {
  if (s.tool === "brush") {
    if (s.gold) return null;
    return items.find((i) => i.tool === "brush" && i.brush === s.brush)?.id ?? null;
  }
  return items.find((i) => i.tool === s.tool)?.id ?? null;
}
