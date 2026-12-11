"use client";

import { useGesture } from "@use-gesture/react";
import {
  ArrowLeft,
  Brush,
  Eraser,
  Maximize,
  PaintBucket,
  Pipette,
  Redo2,
  Spline,
  Stamp,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { Ambient } from "@/lib/canvas/ambient";
import { composeFinal, loadDisplayName, paperCanvas, uploadFinal } from "@/lib/canvas/finish";
import { logFromJson, logToJson } from "@/lib/canvas/log/codec";
import { applied } from "@/lib/canvas/log/history";
import { emptyLog, intToHex, type StrokeLog } from "@/lib/canvas/log/types";
import { loadRemoteLog, loadRemoteOutline } from "@/lib/canvas/remote";
import { CloudSaver, type SaveStatus } from "@/lib/canvas/save";
import { loadLocalLog, saveLocalLog } from "@/lib/canvas/store";
import { fitStage } from "@/lib/canvas/view";
import { StudioWorkerClient } from "@/lib/canvas/worker/client";
import type { RegionSource, StudioState } from "@/lib/canvas/worker/protocol";
import { currentDeviceClass } from "@/lib/rekha/intake/device";
import { getKit, resolveKit } from "@/lib/rekha/kits";
import { defaultKit } from "@/lib/rekha/kits";
import type { StyleKit } from "@/lib/rekha/style/kit";
import { loadOutline, saveOutline } from "@/lib/rekha/store";
import { uploadOutline } from "@/lib/rekha/upload";
import { REKHA_VERSION } from "@/lib/rekha/version";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

import { pushRecent } from "./color";
import { StudioController, type Tool, type ToolSettings } from "./controller";
import { SignSheet } from "./sign-sheet";
import { SuppliesSheet } from "./supplies-sheet";

const classicKit = defaultKit();

const t = messages.studio;
const ART_W = 2048;
const ART_H = 2560;
const RECENT_KEY = "chitrakaari:recent-colours";

type Phase = "loading" | "missing" | "ready" | "error";

const TOOLS: { id: Tool; label: string; Icon: typeof Brush; key: string }[] = [
  { id: "fill", label: t.tools.fill, Icon: PaintBucket, key: "f" },
  { id: "brush", label: t.tools.brush, Icon: Brush, key: "b" },
  { id: "eraser", label: t.tools.eraser, Icon: Eraser, key: "e" },
  { id: "eyedropper", label: t.tools.eyedropper, Icon: Pipette, key: "i" },
  { id: "stamp", label: t.tools.stamp, Icon: Stamp, key: "s" },
  { id: "pattern", label: t.tools.pattern, Icon: Spline, key: "p" },
];

/** Only the tools this kit enables, in a fixed order. */
const toolsFor = (kit: StyleKit) => TOOLS.filter((x) => kit.enabledTools.includes(x.id));

function defaultSettings(kit: StyleKit): ToolSettings {
  const b = kit.brushes.find((x) => x.id === "round") ?? kit.brushes[0]!;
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
  };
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
  const supabase = useMemo(() => createClient(), []);
  const [phase, setPhase] = useState<Phase>("loading");
  const [kit, setKit] = useState<StyleKit>(classicKit);
  const [settings, setSettings] = useState<ToolSettings>(() => defaultSettings(classicKit));
  const [state, setState] = useState<StudioState>({ progress: 0, cursor: 0, length: 0 });
  const [save, setSave] = useState<SaveStatus>("local");
  const [recent, setRecent] = useState<number[]>([]);
  const [sheet, setSheet] = useState(false);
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
  const saver = useRef<CloudSaver | null>(null);
  const linePng = useRef<Blob | null>(null);
  const ambient = useRef<Ambient | null>(null);
  const toolsUsed = useRef(new Set<Tool>());
  const kitRef = useRef<StyleKit>(classicKit);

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
      const count = log.cursor;
      void saveLocalLog({
        artworkId,
        json,
        paintSeconds,
        savedAt: Date.now(),
        cloudSavedAt: 0,
      }).catch(() => {});
      void saver.current?.schedule(json, paintSeconds, count);
    },
    [artworkId],
  );

  // ---------- boot: outline + log from this phone (or Storage), worker, controller ----------
  useEffect(() => {
    let cancelled = false;
    const w = new StudioWorkerClient();
    worker.current = w;
    const cloud = new CloudSaver(supabase, artworkId, setSave);
    saver.current = cloud;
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
      let regions: RegionSource;
      let kitSlug: string;
      let kitVersion: string | undefined;
      if (local) {
        regions = { kind: "rle", bytes: local.regionsRle };
        kitSlug = local.regionsJson.kit;
        kitVersion = local.regionsJson.kitVersion;
        linePng.current = local.linePng;
      } else {
        const remote = await loadRemoteOutline(supabase, artworkId).catch(() => null);
        if (!remote) {
          if (!cancelled) setPhase("missing");
          return;
        }
        regions = { kind: "png", blob: remote.regionsPng };
        kitSlug = remote.regionsJson.kit;
        kitVersion = remote.regionsJson.kitVersion;
        linePng.current = remote.linePng;
      }
      const k = (await resolveKit(kitSlug, kitVersion)) ?? getKit(kitSlug) ?? classicKit;
      const storedLog = await loadLocalLog(artworkId).catch(() => undefined);
      let json = storedLog?.json ?? null;
      if (!json) json = await loadRemoteLog(supabase, artworkId).catch(() => null);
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
          onFill: () => navigator.vibrate?.(10),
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

      // An outline accepted offline finishes uploading now.
      if (local && !local.uploaded) {
        void (async () => {
          const regionsPng = await w.regionsPng();
          await uploadOutline(supabase, {
            artworkId,
            outline: {
              svg: local.svg,
              linePng: local.linePng,
              regionsPng,
              regionsRle: local.regionsRle,
              regionsJson: local.regionsJson,
              options: local.options,
              engineVersion: local.engineVersion,
            },
            durationMs: 0,
            deviceClass: currentDeviceClass(),
          });
          await saveOutline({ ...local, uploaded: true });
        })().catch(() => {});
      }
    })().catch((err: unknown) => {
      console.warn("[studio] failed to open", err);
      if (!cancelled) setPhase("error");
    });

    return () => {
      cancelled = true;
      ctrl.current?.dispose();
      ctrl.current = null;
      void cloud.flush().finally(() => cloud.dispose());
      w.terminate();
      paint.remove();
      if (lineObjectUrl) URL.revokeObjectURL(lineObjectUrl);
    };
  }, [artworkId, supabase, persist]);

  useEffect(() => ctrl.current?.setSettings(settings), [settings, phase]);

  // ---------- leaving the page: flush; pagehide: keepalive ----------
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        ctrl.current?.time.pause();
        void saver.current?.flush();
      }
    };
    const onHide = () => saver.current?.beacon();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
    };
  }, []);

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
      const tool = toolsFor(kitRef.current).find((x) => x.key === e.key.toLowerCase());
      if (tool) chooseTool(tool.id);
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

  function chooseTool(tool: Tool) {
    setSettings((s) => ({ ...s, tool }));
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

  function toggleSound() {
    ambient.current ??= new Ambient();
    if (sound) ambient.current.stop();
    else ambient.current.start();
    setSound(!sound);
  }

  async function openSign() {
    setSignError(false);
    setSigning(true);
    if (!displayName) setDisplayName(await loadDisplayName(supabase).catch(() => ""));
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
      const font = getComputedStyle(document.documentElement)
        .getPropertyValue("--font-tiro")
        .trim();
      const { finalPng, previewJpg } = await composeFinal({
        kit,
        paint,
        linePng: linePng.current,
        signature: name,
        fontFamily: font || "serif",
      });
      const paintSeconds = c.time.seconds;
      const strokeCount = applied(c.log).length;
      persist(c.log);
      await saver.current?.flush();
      await uploadFinal(supabase, {
        artworkId,
        finalPng,
        previewJpg,
        paintSeconds,
        strokeCount,
        signature: name,
      });
      trackEvent("painting_completed", { paint_seconds: paintSeconds, stroke_count: strokeCount });
      // Full navigation on purpose: /send carries its own Content-Security-Policy (Razorpay
      // Checkout), and a CSP only takes effect when the document itself loads.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/send/${artworkId}`);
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
            {save === "saving" ? t.saving : save === "local" ? t.savedOnPhone : t.saved}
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
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.sound}
          aria-pressed={sound}
          onClick={toggleSound}
        >
          {sound ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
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

      <nav
        aria-label={t.tools.label}
        className="flex items-center justify-center gap-1 bg-background/90 px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div role="radiogroup" aria-label={t.tools.label} className="flex gap-1">
          {toolsFor(kit).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={settings.tool === id}
              aria-label={label}
              onClick={() => chooseTool(id)}
              data-testid={`tool-${id}`}
              className={cn(
                "flex size-11 flex-col items-center justify-center rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                settings.tool === id ? "bg-foreground text-background" : "hover:bg-accent",
              )}
            >
              <Icon aria-hidden className="size-6" />
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setSheet(true)}
          aria-label={`${t.supplies}: ${intToHex(settings.color)}`}
          data-testid="open-supplies"
          className="ml-2 flex size-12 items-center justify-center rounded-full border-2 border-foreground/20 outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <span
            className="size-8 rounded-full border border-black/10"
            style={{ backgroundColor: intToHex(settings.color) }}
          />
        </button>
      </nav>

      <SuppliesSheet
        open={sheet}
        onOpenChange={setSheet}
        kit={kit}
        settings={settings}
        recent={recent}
        onChange={changeSettings}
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
