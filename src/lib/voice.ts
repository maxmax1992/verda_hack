interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getBrowserSpeechRecognition(): SpeechCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export interface VoiceCaptureHandle {
  stop: () => void;
}

/**
 * Starts capturing CEO voice input:
 * - If server Whisper transcription is available, records audio via MediaRecorder -> POST /api/audio/transcribe.
 * - Otherwise uses zero-key browser Web Speech API SpeechRecognition.
 */
export async function startVoiceCapture(opts: {
  useServerWhisper: boolean;
  onTranscript: (text: string) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): Promise<VoiceCaptureHandle | null> {
  if (opts.useServerWhisper && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          const form = new FormData();
          form.append("audio", blob, "ceo-voice.webm");
          const res = await fetch("/api/audio/transcribe", { method: "POST", body: form });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
          if (data.text?.trim()) {
            opts.onTranscript(data.text.trim());
          } else {
            opts.onError("No speech detected.");
          }
        } catch (err) {
          opts.onError(err instanceof Error ? err.message : String(err));
        } finally {
          opts.onEnd();
        }
      };

      recorder.start();
      return {
        stop: () => {
          if (recorder.state !== "inactive") recorder.stop();
        },
      };
    } catch (err) {
      opts.onError(err instanceof Error ? err.message : "Microphone permission denied");
      opts.onEnd();
      return null;
    }
  }

  const SpeechCtor = getBrowserSpeechRecognition();
  if (!SpeechCtor) {
    opts.onError("Browser SpeechRecognition unavailable — type in the Shout bar or add an OpenAI key for Whisper.");
    opts.onEnd();
    return null;
  }

  const rec = new SpeechCtor();
  rec.lang = "en-US";
  rec.interimResults = false;
  rec.maxAlternatives = 1;

  let delivered = false;
  rec.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript?.trim();
    if (transcript) {
      delivered = true;
      opts.onTranscript(transcript);
    }
  };
  rec.onerror = (ev) => {
    opts.onError(`Mic error: ${ev.error}`);
  };
  rec.onend = () => {
    if (!delivered) {
      // silent stop
    }
    opts.onEnd();
  };

  try {
    rec.start();
    return {
      stop: () => {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      },
    };
  } catch (err) {
    opts.onError(err instanceof Error ? err.message : "Could not start voice capture");
    opts.onEnd();
    return null;
  }
}

export async function speakAgentReply(text: string, useServerTts: boolean) {
  if (!text.trim()) return;
  if (useServerTts) {
    try {
      const res = await fetch("/api/audio/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice: "alloy" }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.onended = () => URL.revokeObjectURL(url);
        await audio.play();
        return;
      }
    } catch {
      // fall through to browser speechSynthesis
    }
  }

  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore audio autoplay blocks
    }
  }
}
