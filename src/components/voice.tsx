"use client";
import { useEffect, useRef, useState } from "react";

type SR = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

/** Push-to-talk dictation using the browser's speech recognition (Chrome, Edge, Safari, Android). */
export function VoiceButton({ onText, onFinal }: { onText: (t: string) => void; onFinal?: (t: string) => void }) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(true);
  const rec = useRef<SR | null>(null);
  const finalText = useRef("");

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setSupported(false);
      return;
    }
    const r = new Ctor();
    r.lang = process.env.NEXT_PUBLIC_SPEECH_LANG ?? "en-IN";
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      finalText.current = text;
      onText(text);
    };
    r.onend = () => {
      setListening(false);
      if (finalText.current.trim()) onFinal?.(finalText.current.trim());
    };
    r.onerror = () => setListening(false);
    rec.current = r;
  }, [onText, onFinal]);

  if (!supported) return null;
  return (
    <button
      type="button"
      aria-label={listening ? "Stop listening" : "Speak"}
      onClick={() => {
        if (listening) rec.current?.stop();
        else {
          finalText.current = "";
          rec.current?.start();
          setListening(true);
        }
      }}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-lg ${listening ? "animate-pulse bg-red-500 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}
    >
      {listening ? "■" : "🎤"}
    </button>
  );
}
