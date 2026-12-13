"use client";

import { useGesture } from "@use-gesture/react";
import {
  ArrowLeft,
  Brush,
  Droplets,
  Ellipsis,
  Eraser,
  Maximize,
  PaintBucket,
  Redo2,
  Spline,
  Stamp,
  Undo2,
  Waves,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { Ambient } from "@/lib/canvas/ambient";
import { composeFinal, paperCanvas } from "@/lib/canvas/finish";
import { saveFinished } from "@/lib/canvas/finished";
import { logFromJson, logToJson } from "@/lib/canvas/log/codec";
import { applied } from "@/lib/canvas/log/history";
import { emptyLog, intToHex, type StrokeLog } from "@/lib/canvas/log/types";
import { loadLocalLog, saveLocalLog } from "@/lib/canvas/store";
import { fitStage } from "@/lib/canvas/view";
import { StudioWorkerClient } from "@/lib/canvas/worker/client";
import type { RegionSource, StudioState } from "@/lib/canvas/worker/protocol";
import { draftPayload } from "@/lib/rekha/intake/draft";
import { loadIntake } from "@/lib/rekha/intake/store";
import type { SkinTone } from "@/lib/rekha/intake/skin-tone";
import { type Suggestion, suggestionsFor } from "@/lib/canvas/suggestions";
import { getKit, resolveKit } from "@/lib/rekha/kits";
import { defaultKit } from "@/lib/rekha/kits";
import type { StyleKit } from "@/lib/rekha/style/kit";
import { loadOutline } from "@/lib/rekha/store";
import { REKHA_VERSION } from "@/lib/rekha/version";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

import { pushRecent } from "./color";
import { StudioController, type Tool, type ToolSettings } from "./controller";
import { MoreSheet } from "./more-sheet";
import { SignSheet } from "./sign-sheet";
import { SuppliesSheet } from "./supplies-sheet";
import { activeItem, mainBrush, type ToolbarId, toolbarFor } from "./toolbar";

const classicKit = defaultKit();

const t = messages.studio;
const ART_W = 2048;
const ART_H = 2560;
const RECENT_KEY = "chitrakaari:recent-colours";
const PAINTER_KEY = "chitrakaari:painter-name";

type Phase = "loading" | "missing" | "ready" | "error";

const ICONS: Record<ToolbarId, typeof Brush> = {
  fill: PaintBucket,
  brush: Brush,
  wash: Droplets,
  hatch: Waves,
  stamp: Stamp,
  pattern: Spline,
  eraser: Eraser,
};

function defaultSettings(kit: StyleKit): ToolSettings {
  const b = mainBrush(kit);
  return {
    tool: "fill",
    color: parseInt(kit.palette[1]?.hex.slice(1) ?? "C0392B", 16),
    brush: b.id,
    size: b.size,
    soft: Math.round(b.softness * 100),
    stayInside: true,
    motifId: kit.motifs[0]?.id ?? null,
    stampSize: kit.motifs[0]?.defaultSize ?? 200,
    stampRot: 0,
    patternId: kit.patterns[0]?.id ?? null,
    hatchId: kit.hatches?.[0]?.id ?? null,
    gold: false,
  };
}

/** The signature prefill: the last name used on this phone, else their own name when painting themselves. */
async function painterName(artworkId: string): Promise<string> {
  try {
    const saved = localStorage.getItem(PAINTER_KEY);
    if (saved) return saved;
  } catch {
    /* private mode */
  }
  const intake = await loadIntake(artworkId).catch(() => null);
  return intake?.subject?.relationship === "myself" ? intake.subject.name : "";
}

function readRecent(): number[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x)).slice(0, 8) : [];
  } catch {
    return [];
  }
}

/**
 * The painting studio. Canvas stack (bottom to top): paper, paint (drawn by the worker), line
 * (the outline PNG), UI overlay (live stroke preview). One CSS transform pans and zooms the
 * first three; per-pointer work happens in StudioController, never in React state.
 */
export function Studio({ artworkId }: { artworkId: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [kit, setKit] = useState<StyleKit>(classicKit);
  const [settings, setSettings] = useState<ToolSettings>(() => defaultSettings(classicKit));
  const [state, setState] = useState<StudioState>({ progress: 0, cursor: 0, length: 0 });
  const [recent, setRecent] = useState<number[]>([]);
  const [sheet, setSheet] = useState(false);
  const [more, setMore] = useState(false);
  const [suggest, setSuggest] = useState<{
    region: number;
    kind: string;
    chips: Suggestion[];
  } | null>(null);
  const [signing, setSigning] = useState(false);
  const [signBusy, setSignBusy] = useState(false);
  const [signError, setSignError] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [sound, setSound] = useState(false);
  const [lineUrl, setLineUrl] = useState<string | null>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });

  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const paintHostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const ctrl = useRef<StudioController | null>(null);
  const worker = useRef<StudioWorkerClient | null>(null);
  const linePng = useRef<Blob | null>(null);
  const ambient = useRef<Ambient | null>(null);
  const toolsUsed = useRef(new Set<Tool>());
  const kitRef = useRef<StyleKit>(classicKit);
  const regionKinds = useRef(new Map<number, string>());
  const skinTone = useRef<SkinTone | null>(null);

  // ---------- fit the stage to the space available ----------
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setStage(fitStage(width, height, ART_W, ART_H));
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  useEffect(() => ctrl.current?.resize(), [stage]);

  // ---------- persistence ----------
  const persist = useCallback(
    (log: StrokeLog) => {
      const c = ctrl.current;
      const json = logToJson(log);
      const paintSeconds = c?.time.seconds ?? 0;
      void saveLocalLog({ artworkId, json, paintSeconds, savedAt: Date.now() }).catch(() => {});
    },
    [artworkId],
  );

  // ---------- boot: outline + log from this phone, worker, controller ----------
  useEffect(() => {
    let cancelled = false;
    const w = new StudioWorkerClient();
    worker.current = w;
    // The paint canvas is created here (not in JSX) because a canvas can be transferred to a
    // worker only once, and React may mount this effect twice in development.
    const paint = document.createElement("canvas");
    paint.width = ART_W;
    paint.height = ART_H;
    paint.className = "absolute inset-0 size-full";
    paint.setAttribute("aria-hidden", "true");
    let lineObjectUrl: string | null = null;

    (async () => {
      const t0 = performance.now();
      const local = await loadOutline(artworkId).catch(() => undefined);
      if (!local) {
        if (!cancelled) setPhase("missing");
        return;
      }
      const regions: RegionSource = { kind: "rle", bytes: local.regionsRle };
      const kitSlug = local.regionsJson.kit;
      const kitVersion = local.regionsJson.kitVersion;
      linePng.current = local.linePng;
      regionKinds.current = new Map(local.regionsJson.regions.map((x) => [x.id, x.kind]));
      skinTone.current =
        (await loadIntake(artworkId).catch(() => null))?.analysis?.skinTone ?? null;
      const k = (await resolveKit(kitSlug, kitVersion)) ?? getKit(kitSlug) ?? classicKit;
      const storedLog = await loadLocalLog(artworkId).catch(() => undefined);
      const json = storedLog?.json ?? null;
      let log: StrokeLog | null = null;
      try {
        log = json ? logFromJson(json) : null;
      } catch {
        log = null;
      }
      if (cancelled) return;

      const host = paintHostRef.current;
      if (!host) return;
      host.appendChild(paint);
      const offscreen =
        "transferControlToOffscreen" in paint ? paint.transferControlToOffscreen() : null;
      if (!offscreen) {
        const g = paint.getContext("2d")!;
        w.onPixels = (rect, data) =>
          g.putImageData(
            new ImageData(data as Uint8ClampedArray<ArrayBuffer>, rect[2], rect[3]),
            rect[0],
            rect[1],
          );
      }
      const inited = await w.init({
        regions,
        kitSlug: k.slug,
        kit: k,
        cmds: log?.cmds ?? [],
        cursor: log?.cursor ?? 0,
        defs: log?.defs ?? { motifs: {}, patterns: {} },
        expectedHash: log?.regionsHash ?? null,
        canvas: offscreen,
      });
      if (cancelled) return;
      const startLog: StrokeLog =
        log && !inited.discarded
          ? log
          : emptyLog(k.slug, local?.engineVersion ?? REKHA_VERSION, inited.regionsHash, k.version);

      const paper = paperCanvas(k);
      paper.className = "absolute inset-0 size-full";
      paper.setAttribute("aria-hidden", "true");
      paperRef.current?.replaceChildren(paper);
      lineObjectUrl = URL.createObjectURL(linePng.current!);
      setLineUrl(lineObjectUrl);
      setKit(k);
      kitRef.current = k;
      setSettings((s) => (k === classicKit ? s : defaultSettings(k)));
      setRecent(readRecent());

      const c = new StudioController(
        stageRef.current!,
        artRef.current!,
        overlayRef.current!,
        w,
        inited.owner,
        { width: inited.width, height: inited.height },
        k,
        startLog,
        storedLog?.paintSeconds ?? 0,
        defaultSettings(k),
        {
          onCommand: (cmd, l) => {
            persist(l);
            if (l.cmds.length === 1 && l.cursor === 1 && cmd === l.cmds[0])
              trackEvent("first_stroke", {
                tool:
                  cmd.t === "fill"
                    ? "fill"
                    : cmd.t === "erase"
                      ? "eraser"
                      : cmd.t === "stroke"
                        ? "brush"
                        : cmd.t,
              });
          },
          onState: (st) => setState(st),
          onPicked: (color) => {
            setSettings((s) => ({ ...s, color, tool: s.tool === "eyedropper" ? "fill" : s.tool }));
          },
          onFill: (region) => {
            navigator.vibrate?.(10);
            const kind = regionKinds.current.get(region) ?? "";
            const chips = suggestionsFor(k, kind, skinTone.current);
            setSuggest(chips.length ? { region, kind, chips } : null);
          },
          onStamp: (motif) => trackEvent("stamp_used", { style: k.slug, motif }),
          onPattern: (pattern) => trackEvent("pattern_used", { style: k.slug, pattern }),
        },
      );
      ctrl.current = c;
      setState(inited.state);
      setPhase("ready");
      trackEvent("studio_opened", { restored: startLog.cmds.length > 0 });
      if (process.env.NODE_ENV !== "production" || location.search.includes("debug=1"))
        console.info(
          `[studio] ready in ${Math.round(performance.now() - t0)} ms (worker ${inited.ms} ms)`,
        );
    })().catch((err: unknown) => {
      console.warn("[studio] failed to open", err);
      if (!cancelled) setPhase("error");
    });

    return () => {
      cancelled = true;
      ctrl.current?.dispose();
      ctrl.current = null;
      w.terminate();
      paint.remove();
      if (lineObjectUrl) URL.revokeObjectURL(lineObjectUrl);
    };
  }, [artworkId, persist]);

  useEffect(() => ctrl.current?.setSettings(settings), [settings, phase]);

  // ---------- leaving the page: every command is already in IndexedDB; save the timer too ----------
  useEffect(() => {
    const save = () => {
      const c = ctrl.current;
      if (c) persist(c.log);
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        ctrl.current?.time.pause();
        save();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", save);
    };
  }, [persist]);

  // ---------- pan and zoom (two fingers, trackpad, wheel) ----------
  useGesture(
    {
      onPinch: ({ origin: [ox, oy], offset: [scale], memo, first }) => {
        const c = ctrl.current;
        if (!c) return memo;
        const prev = (first ? { ox, oy } : memo) as { ox: number; oy: number };
        c.panBy(ox - prev.ox, oy - prev.oy);
        c.zoomBy(scale / c.currentView.scale, ox, oy);
        return { ox, oy };
      },
      onWheel: ({ event, delta: [dx, dy] }) => {
        const c = ctrl.current;
        if (!c) return;
        event.preventDefault();
        if (event.ctrlKey || event.metaKey)
          c.zoomBy(Math.exp(-dy / 200), event.clientX, event.clientY);
        else c.panBy(-dx, -dy);
      },
    },
    {
      target: stageRef,
      eventOptions: { passive: false },
      pinch: {
        scaleBounds: { min: 1, max: 8 },
        from: () => [ctrl.current?.currentView.scale ?? 1, 0],
        pointer: { touch: true },
      },
    },
  );

  // ---------- keyboard shortcuts ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [role=dialog]")) return;
      const c = ctrl.current;
      if (!c) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) c.redo();
        else c.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        c.redo();
        return;
      }
      if (mod || e.altKey) return;
      const item = toolbarFor(kitRef.current).find((x) => x.key === e.key.toLowerCase());
      if (item) chooseTool(item.tool, item.brush);
      else if (e.key.toLowerCase() === "i" && kitRef.current.enabledTools.includes("eyedropper"))
        chooseTool("eyedropper");
      else if (e.key === "[") setSettings((s) => ({ ...s, size: Math.max(2, s.size - 4) }));
      else if (e.key === "]") setSettings((s) => ({ ...s, size: Math.min(160, s.size + 4) }));
      else if (e.key === "0") c.resetView();
      else if (e.key === "+" || e.key === "=") c.zoomBy(1.25);
      else if (e.key === "-") c.zoomBy(0.8);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => () => ambient.current?.dispose(), []);

  function chooseTool(tool: Tool, brush?: string) {
    setSuggest(null);
    setSettings((s) => {
      if (!brush) return { ...s, tool };
      const b = kitRef.current.brushes.find((x) => x.id === brush);
      return b
        ? { ...s, tool, brush, size: b.size, soft: Math.round(b.softness * 100), gold: false }
        : { ...s, tool };
    });
    if (!toolsUsed.current.has(tool)) {
      toolsUsed.current.add(tool);
      trackEvent("tool_used", { tool });
    }
  }

  function changeSettings(patch: Partial<ToolSettings>) {
    setSettings((s) => ({ ...s, ...patch }));
    if (patch.color !== undefined) {
      const next = pushRecent(recent, patch.color);
      setRecent(next);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* private mode */
      }
    }
    if (patch.tool) chooseTool(patch.tool);
  }

  /** A suggestion chip: repaint the region just tapped, and make it the current colour. */
  function applySuggestion(hex: string) {
    if (!suggest) return;
    const color = parseInt(hex.slice(1), 16);
    ctrl.current?.fillRegion(suggest.region, color);
    changeSettings({ color });
  }

  function toggleSound() {
    ambient.current ??= new Ambient();
    if (sound) ambient.current.stop();
    else ambient.current.start();
    setSound(!sound);
  }

  async function openSign() {
    setSignError(false);
    setSigning(true);
    if (!displayName) setDisplayName(await painterName(artworkId));
  }

  async function finish(name: string) {
    const c = ctrl.current;
    const w = worker.current;
    if (!c || !w || !linePng.current) return;
    setSignBusy(true);
    setSignError(false);
    try {
      await c.settled();
      const paint = await w.exportPixels();
      const css = getComputedStyle(document.documentElement);
      const font = css.getPropertyValue("--font-tiro").trim();
      const ui = css.getPropertyValue("--font-mukta").trim();
      const { finalPng, previewJpg } = await composeFinal({
        kit,
        paint,
        linePng: linePng.current,
        signature: name,
        fontFamily: font || "serif",
        creditFontFamily: ui || "sans-serif",
      });
      const paintSeconds = c.time.seconds;
      const strokeCount = applied(c.log).length;
      persist(c.log);
      const intake = await loadIntake(artworkId).catch(() => null);
      await saveFinished({
        artworkId,
        finalPng,
        previewJpg,
        regionsPng: await w.regionsPng(),
        signature: name,
        kitSlug: kit.slug,
        paintSeconds,
        strokeCount,
        finishedAt: Date.now(),
        draft: intake ? draftPayload(intake) : null,
      });
      try {
        localStorage.setItem(PAINTER_KEY, name);
      } catch {
        /* private mode */
      }
      trackEvent("painting_completed", { paint_seconds: paintSeconds, stroke_count: strokeCount });
      router.push(`/finish/${artworkId}`);
    } catch {
      setSignError(true);
      setSignBusy(false);
    }
  }

  if (phase === "missing" || phase === "error") {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8">
        <h1 className="font-display text-3xl">{t.title}</h1>
        <p role="alert">{phase === "missing" ? t.missing : t.failed}</p>
        {phase === "error" ? (
          <Button onClick={() => location.reload()}>{t.retry}</Button>
        ) : (
          <Button asChild>
            <Link href="/create">{messages.outline.startAgain}</Link>
          </Button>
        )}
      </div>
    );
  }

  const pct = Math.round(state.progress * 100);
  const ready = phase === "ready";

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#EFE8DA]" data-testid="studio">
      <header className="flex items-center gap-1 bg-background/90 px-2 py-1 shadow-sm">
        <Button asChild variant="ghost" size="icon" aria-label={t.back}>
          <Link href={`/outline/${artworkId}`}>
            <ArrowLeft aria-hidden />
          </Link>
        </Button>
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="font-medium tabular-nums" data-testid="progress" aria-live="polite">
            {t.painted(pct)}
          </span>
          <span className="truncate text-sm text-muted-foreground" data-testid="save-status">
            {t.savedOnPhone}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.undo}
          disabled={!ready || state.cursor === 0}
          onClick={() => ctrl.current?.undo()}
          data-testid="undo"
        >
          <Undo2 aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.redo}
          disabled={!ready || state.cursor >= state.length}
          onClick={() => ctrl.current?.redo()}
          data-testid="redo"
        >
          <Redo2 aria-hidden />
        </Button>
        <Button disabled={!ready} onClick={() => void openSign()} data-testid="finish">
          {t.finish}
        </Button>
      </header>

      <div ref={boxRef} className="relative flex min-h-0 flex-1 items-center justify-center p-2">
        <div
          ref={stageRef}
          className="relative touch-none overflow-hidden rounded-md bg-[#FBF7EF] shadow-md select-none"
          style={{ width: stage.width, height: stage.height }}
          role="application"
          aria-label={t.canvasLabel}
          aria-busy={!ready}
          data-testid="stage"
        >
          <div
            ref={artRef}
            className="absolute inset-0 origin-top-left will-change-transform"
            data-testid="art"
          >
            <div ref={paperRef} className="absolute inset-0" />
            <div ref={paintHostRef} className="absolute inset-0" data-testid="paint-layer" />
            {lineUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- on-device blob URL of the line layer
              <img
                src={lineUrl}
                alt=""
                className="pointer-events-none absolute inset-0 size-full"
                draggable={false}
              />
            )}
          </div>
          <canvas
            ref={overlayRef}
            className="pointer-events-none absolute inset-0 size-full"
            aria-hidden
          />
          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-muted-foreground">
              {t.loading}
            </div>
          )}
        </div>
        <div className="absolute right-3 bottom-3 flex flex-col gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label={t.zoomIn}
            onClick={() => ctrl.current?.zoomBy(1.25)}
          >
            <ZoomIn aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={t.zoomOut}
            onClick={() => ctrl.current?.zoomBy(0.8)}
          >
            <ZoomOut aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={t.fitView}
            onClick={() => ctrl.current?.resetView()}
          >
            <Maximize aria-hidden />
          </Button>
        </div>
      </div>

      <div className="bg-background/90 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-1px_0_rgba(0,0,0,0.06)]">
        <div className="flex h-14 items-center gap-2 px-2" data-testid="colour-row">
          <button
            type="button"
            onClick={() => setSheet(true)}
            aria-label={`${t.supplies}: ${intToHex(settings.color)}`}
            data-testid="open-supplies"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-foreground/20 outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <span
              className="size-8 rounded-full border border-black/10"
              style={{
                background: settings.gold
                  ? "linear-gradient(135deg,#7d5f22,#C9A24A,#f2dfa4)"
                  : intToHex(settings.color),
              }}
            />
          </button>
          {suggest ? (
            <div
              className="flex min-w-0 flex-1 items-center gap-2"
              role="group"
              aria-label={t.ideasFor(
                t.kinds[suggest.kind as keyof typeof t.kinds] ?? t.kinds.other,
              )}
              data-testid="suggestions"
            >
              <span className="hidden shrink-0 text-sm text-muted-foreground min-[400px]:inline">
                {t.ideas}
              </span>
              <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1">
                {suggest.chips.map((c, i) => (
                  <button
                    key={`${c.hex}-${i}`}
                    type="button"
                    onClick={() => applySuggestion(c.hex)}
                    aria-label={c.name}
                    title={c.name}
                    data-testid={`suggestion-${i}`}
                    className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border bg-card py-1 pr-3 pl-1 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                  >
                    <span
                      className="size-7 rounded-full border border-black/10"
                      style={{ backgroundColor: c.hex }}
                      aria-hidden
                    />
                    <span className="whitespace-nowrap">{c.name}</span>
                  </button>
                ))}
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t.closeIdeas}
                onClick={() => setSuggest(null)}
              >
                <X aria-hidden />
              </Button>
            </div>
          ) : (
            <div
              className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1"
              role="group"
              aria-label={t.palette}
            >
              {kit.palette.map((p) => {
                const c = parseInt(p.hex.slice(1), 16);
                return (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => changeSettings({ color: c })}
                    aria-label={p.name}
                    aria-pressed={c === settings.color}
                    title={p.name}
                    className={cn(
                      "size-11 shrink-0 rounded-full border border-black/15 outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                      c === settings.color && "ring-2 ring-foreground ring-offset-1",
                    )}
                    style={{ backgroundColor: p.hex }}
                  />
                );
              })}
            </div>
          )}
        </div>
        <nav aria-label={t.tools.label} className="flex items-center justify-center gap-0.5 px-1">
          <div role="radiogroup" aria-label={t.tools.label} className="flex gap-0.5">
            {toolbarFor(kit).map((item) => {
              const Icon = ICONS[item.id];
              const on = activeItem(toolbarFor(kit), settings) === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={t.tools[item.id]}
                  title={t.tools[item.id]}
                  onClick={() => {
                    chooseTool(item.tool, item.brush);
                    if ((item.id === "stamp" || item.id === "hatch") && on) setSheet(true);
                  }}
                  data-testid={`tool-${item.id}`}
                  className={cn(
                    "flex size-11 flex-col items-center justify-center rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                    on ? "bg-foreground text-background" : "hover:bg-accent",
                  )}
                >
                  <Icon aria-hidden className="size-6" />
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setMore(true)}
            aria-label={t.tools.more}
            title={t.tools.more}
            data-testid="open-more"
            className={cn(
              "flex size-11 items-center justify-center rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
              activeItem(toolbarFor(kit), settings) === null
                ? "bg-foreground text-background"
                : "hover:bg-accent",
            )}
          >
            <Ellipsis aria-hidden className="size-6" />
          </button>
        </nav>
      </div>

      <SuppliesSheet
        open={sheet}
        onOpenChange={setSheet}
        kit={kit}
        settings={settings}
        recent={recent}
        onChange={changeSettings}
      />
      <MoreSheet
        open={more}
        onOpenChange={setMore}
        kit={kit}
        settings={settings}
        sound={sound}
        onToggleSound={toggleSound}
        onChange={changeSettings}
        onChooseTool={(tool, brush) => {
          chooseTool(tool, brush);
          setMore(false);
        }}
      />
      <SignSheet
        open={signing}
        onOpenChange={setSigning}
        initialName={displayName}
        busy={signBusy}
        error={signError}
        onSign={(n) => void finish(n)}
      />
    </div>
  );
}
