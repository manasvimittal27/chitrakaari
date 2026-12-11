"use client";

import { useEffect, useRef, useState } from "react";

import { setGiftVoiceNote } from "@/app/(app)/send/actions";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { messages } from "@/messages/en";

import { Notice } from "./field";

const t = messages.send.voice;
const MAX_SECONDS = 30;

/** webm/opus where supported (Chrome, Android), mp4/aac on iOS Safari. */
export function pickAudioFormat(isSupported: (type: string) => boolean) {
  if (isSupported("audio/webm;codecs=opus"))
    return { mime: "audio/webm;codecs=opus", contentType: "audio/webm", ext: "webm" as const };
  if (isSupported("audio/mp4"))
    return { mime: "audio/mp4", contentType: "audio/mp4", ext: "m4a" as const };
  return null;
}

/** Feature-flagged voice note: max 30 s, uploaded straight to voice-notes/{uid}/{giftId}.{ext}. */
export function VoiceNote({ giftId, initialPath }: { giftId: string; initialPath: string | null }) {
  const [state, setState] = useState<"idle" | "recording" | "saving" | "saved" | "error">(
    initialPath ? "saved" : "idle",
  );
  const [message, setMessage] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      recorder.current?.stream.getTracks().forEach((tr) => tr.stop());
    },
    [],
  );

  const supported = typeof window !== "undefined" && "MediaRecorder" in window;
  if (!supported) return <p className="text-sm text-muted-foreground">{t.unsupported}</p>;

  async function start() {
    const format = pickAudioFormat((type) => MediaRecorder.isTypeSupported(type));
    if (!format) {
      setMessage(t.unsupported);
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setMessage(t.denied);
      return;
    }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream, { mimeType: format.mime, audioBitsPerSecond: 32_000 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      void save(new Blob(chunks, { type: format.contentType }), format.ext, format.contentType);
    };
    recorder.current = rec;
    rec.start();
    setSeconds(0);
    setMessage(null);
    setState("recording");
    timer.current = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS) stop();
        return s + 1;
      });
    }, 1000);
  }

  function stop() {
    if (timer.current) clearInterval(timer.current);
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  async function save(blob: Blob, ext: "webm" | "m4a", contentType: string) {
    setState("saving");
    try {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("no user");
      const path = `${data.user.id}/${giftId}.${ext}`;
      const up = await supabase.storage
        .from("voice-notes")
        .upload(path, blob, { contentType, upsert: true });
      if (up.error) throw up.error;
      const res = await setGiftVoiceNote(giftId, path);
      if (!res.ok) throw new Error("attach failed");
      setState("saved");
    } catch {
      setState("error");
      setMessage(t.failed);
    }
  }

  async function remove() {
    const res = await setGiftVoiceNote(giftId, null);
    if (res.ok) setState("idle");
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <p className="font-medium">{t.label}</p>
      <p className="text-sm text-muted-foreground">{t.hint}</p>
      {state === "recording" ? (
        <Button variant="secondary" onClick={stop} aria-live="polite">
          {t.stop} · {t.recording(seconds)}
        </Button>
      ) : state === "saved" ? (
        <div className="flex items-center justify-between gap-2">
          <span>{t.saved}</span>
          <Button variant="ghost" onClick={() => void remove()}>
            {t.remove}
          </Button>
        </div>
      ) : (
        <Button variant="outline" onClick={() => void start()} disabled={state === "saving"}>
          {t.record}
        </Button>
      )}
      {message ? <Notice tone="error">{message}</Notice> : null}
    </div>
  );
}
