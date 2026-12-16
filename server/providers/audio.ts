import type { ProviderConfigStore } from "../config";

export async function transcribeAudioBlob(
  audioBlob: Blob,
  filename: string,
  configStore: ProviderConfigStore
): Promise<{ text: string; provider: "openai" }> {
  const secrets = configStore.getSecrets();
  if (!secrets.openaiApiKey) {
    throw new Error("OPENAI_API_KEY not configured (browser Web Speech fallback available on client)");
  }

  const form = new FormData();
  form.append("file", audioBlob, filename || "voice.webm");
  form.append("model", "whisper-1");

  const res = await fetch(`${secrets.openaiBaseUrl}/audio/transcriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secrets.openaiApiKey}`,
    },
    body: form,
  });

  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`Whisper transcription failed (${res.status}): ${err.slice(0, 180)}`);
  }

  const data = (await res.json()) as { text?: string };
  return { text: (data.text ?? "").trim(), provider: "openai" };
}

export async function synthesizeSpeech(
  text: string,
  voice: string,
  configStore: ProviderConfigStore
): Promise<ArrayBuffer> {
  const secrets = configStore.getSecrets();
  if (!secrets.openaiApiKey) {
    throw new Error("OPENAI_API_KEY not configured for TTS");
  }

  const res = await fetch(`${secrets.openaiBaseUrl}/audio/speech`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${secrets.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: "tts-1",
      voice: voice || "alloy",
      input: text.slice(0, 400),
    }),
  });

  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`TTS failed (${res.status}): ${err.slice(0, 180)}`);
  }

  return await res.arrayBuffer();
}
