import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ClipboardList,
  Cpu,
  Eye,
  KeyRound,
  Megaphone,
  Mic,
  MicOff,
  Send,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  Employee,
  ProviderConfigPublic,
  ServerWsMessage,
  WorldSnapshot,
} from "../shared/types";
import { EmployeeWindow } from "./components/EmployeeWindow";
import { EscalationsModal } from "./components/EscalationsModal";
import { KanbanModal } from "./components/KanbanModal";
import { ModelTableModal } from "./components/ModelTableModal";
import { ProvidersModal } from "./components/ProvidersModal";
import { TeamModal } from "./components/TeamModal";
import type { CameraMode } from "./game/playerController";
import { FounderHouseWorld, type TargetPrompt } from "./game/world";
import { api } from "./lib/api";
import { speakAgentReply, startVoiceCapture, type VoiceCaptureHandle } from "./lib/voice";

type ActiveModal =
  | null
  | { kind: "board" }
  | { kind: "models" }
  | { kind: "team" }
  | { kind: "escalations" }
  | { kind: "providers" }
  | { kind: "employee"; employeeId: string };

interface ToastItem {
  id: string;
  level: "info" | "warn" | "success";
  text: string;
}

const EMPTY_PROVIDERS: ProviderConfigPublic = {
  defaultProvider: "auto",
  verdaConfigured: false,
  verdaBaseUrl: "https://inference.verda.com/v1",
  verdaModel: "kimi-k3-1-pro",
  codexAvailable: false,
  codexModel: "default",
  openaiConfigured: false,
  openaiBaseUrl: "https://api.openai.com/v1",
  openaiModel: "gpt-4o",
  eveConfigured: false,
  eveBaseUrl: "http://127.0.0.1:3030",
  audioTranscriptionAvailable: false,
  ttsAvailable: false,
};

function activeProviderBadge(p: ProviderConfigPublic): { label: string; isDemo: boolean } {
  const pref = p.defaultProvider;
  if (pref === "eve" && p.eveConfigured) return { label: "EVE", isDemo: false };
  if (pref === "verda" && p.verdaConfigured) return { label: "KIMI · VERDA", isDemo: false };
  if (pref === "codex" && p.codexAvailable) return { label: "CHATGPT · CODEX", isDemo: false };
  if (pref === "openai" && p.openaiConfigured) return { label: "CHATGPT · API", isDemo: false };
  if (pref === "demo") return { label: "DEMO MODE", isDemo: true };
  if (p.verdaConfigured && p.codexAvailable) return { label: "KIMI + CHATGPT", isDemo: false };
  if (p.eveConfigured) return { label: "EVE", isDemo: false };
  if (p.verdaConfigured) return { label: "KIMI · VERDA", isDemo: false };
  if (p.codexAvailable) return { label: "CHATGPT · CODEX", isDemo: false };
  if (p.openaiConfigured) return { label: "CHATGPT · API", isDemo: false };
  return { label: "DEMO MODE", isDemo: true };
}

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<FounderHouseWorld | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const voiceHandleRef = useRef<VoiceCaptureHandle | null>(null);

  const [snapshot, setSnapshot] = useState<WorldSnapshot | null>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [target, setTarget] = useState<TargetPrompt | null>(null);
  const [nearby, setNearby] = useState<{ employee: Employee; distance: number } | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraMode>("fps");
  const [pointerLocked, setPointerLocked] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [talkText, setTalkText] = useState("");
  const [recordingMode, setRecordingMode] = useState<null | "proximity" | "shout">(null);
  const [ttsEnabled, setTtsEnabled] = useState(false);

  const pushToast = useCallback((level: ToastItem["level"], text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, level, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  // Mount Three.js 3D world
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const world = new FounderHouseWorld(el, {
      onTargetChange: (t) => setTarget(t),
      onNearbyEmployeeChange: (n) => setNearby(n),
      onCameraModeChange: (m) => setCameraMode(m),
      onPointerLockChange: (locked) => setPointerLocked(locked),
      onCeoPose: (pose) => {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ceo_pose", payload: pose }));
        }
      },
      onInteract: (t) => {
        if (t.kind === "board") {
          setModal({ kind: "board" });
        } else if (t.kind === "model_table") {
          setModal({ kind: "models" });
        } else if (t.kind === "employee" && t.employeeId) {
          setModal({ kind: "employee", employeeId: t.employeeId });
        }
      },
    });
    worldRef.current = world;

    return () => {
      world.dispose();
      worldRef.current = null;
    };
  }, []);

  // Sync modal state with 3D controls lock
  useEffect(() => {
    worldRef.current?.setUiBlocked(modal !== null);
  }, [modal]);

  // Live WebSocket + initial REST fetch
  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    api
      .getState()
      .then((snap) => {
        if (!closed) {
          setSnapshot(snap);
          worldRef.current?.syncSnapshot(snap);
        }
      })
      .catch(() => {
        // WS will populate once backend is ready
      });

    const connectWs = () => {
      if (closed) return;
      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${proto}://${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as ServerWsMessage;
          if (msg.type === "snapshot") {
            setSnapshot(msg.payload);
            worldRef.current?.syncSnapshot(msg.payload);
          } else if (msg.type === "shout") {
            worldRef.current?.triggerShoutEffect(msg.payload);
          } else if (msg.type === "toast") {
            pushToast(msg.payload.level, msg.payload.text);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connectWs, 1500);
        }
      };
    };

    connectWs();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [pushToast]);

  const sendCeoSpeech = useCallback(
    async (message: string, mode: "proximity" | "shout") => {
      const clean = message.trim();
      if (!clean) return;
      const ceoPos = worldRef.current?.getCeoPose() ?? { x: 0, z: 3.6 };

      if (mode === "proximity" && !nearby) {
        pushToast("warn", "Walk closer to an employee to talk directly, or use Shout!");
        return;
      }

      try {
        const res = await api.ceoTalk({
          message: clean,
          mode,
          ceoPos: { x: ceoPos.x, z: ceoPos.z },
          targetEmployeeId: mode === "proximity" ? nearby?.employee.id : undefined,
        });
        if (res.replies.length > 0) {
          const first = res.replies[0];
          pushToast("info", `${first.name}: "${first.reply}"`);
          if (ttsEnabled) {
            void speakAgentReply(first.reply, Boolean(snapshot?.providers.ttsAvailable));
          }
        }
      } catch (err) {
        pushToast("warn", err instanceof Error ? err.message : "Failed to deliver message");
      }
    },
    [nearby, pushToast, snapshot?.providers.ttsAvailable, ttsEnabled]
  );

  const toggleVoiceCapture = useCallback(
    async (mode: "proximity" | "shout") => {
      if (recordingMode) {
        voiceHandleRef.current?.stop();
        voiceHandleRef.current = null;
        setRecordingMode(null);
        return;
      }
      if (mode === "proximity" && !nearby) {
        pushToast("warn", "Walk closer to an employee first, or press [G] to Shout across the house.");
        return;
      }

      setRecordingMode(mode);
      pushToast(
        "info",
        mode === "shout"
          ? "Listening for CEO Shout... press again to send."
          : `Listening to talk to ${nearby?.employee.name}... press again to send.`
      );

      const handle = await startVoiceCapture({
        useServerWhisper: Boolean(snapshot?.providers.audioTranscriptionAvailable),
        onTranscript: (text) => {
          setTalkText(text);
          void sendCeoSpeech(text, mode);
        },
        onError: (msg) => pushToast("warn", msg),
        onEnd: () => {
          voiceHandleRef.current = null;
          setRecordingMode(null);
        },
      });

      voiceHandleRef.current = handle;
    },
    [nearby, pushToast, recordingMode, sendCeoSpeech, snapshot?.providers.audioTranscriptionAvailable]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape" && modal) {
        setModal(null);
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (modal) return;

      if (e.code === "KeyV") {
        worldRef.current?.toggleCameraMode();
      } else if (e.code === "KeyE") {
        const fired = worldRef.current?.triggerCurrentInteraction();
        if (!fired && nearby) {
          setModal({ kind: "employee", employeeId: nearby.employee.id });
        }
      } else if (e.code === "KeyB") {
        setModal({ kind: "board" });
      } else if (e.code === "KeyM") {
        setModal({ kind: "models" });
      } else if (e.code === "KeyT") {
        setModal({ kind: "team" });
      } else if (e.code === "KeyK") {
        setModal({ kind: "providers" });
      } else if (e.code === "KeyX") {
        setModal({ kind: "escalations" });
      } else if (e.code === "KeyF") {
        void toggleVoiceCapture("proximity");
      } else if (e.code === "KeyG") {
        void toggleVoiceCapture("shout");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modal, nearby, toggleVoiceCapture]);

  function handleTalkSubmit(e: FormEvent, mode: "proximity" | "shout") {
    e.preventDefault();
    if (!talkText.trim()) return;
    const text = talkText;
    setTalkText("");
    void sendCeoSpeech(text, mode);
  }

  const employees = snapshot?.employees ?? [];
  const tasks = snapshot?.tasks ?? [];
  const escalations = snapshot?.escalations ?? [];
  const comms = snapshot?.comms ?? [];
  const models = snapshot?.models ?? [];
  const providers = snapshot?.providers ?? EMPTY_PROVIDERS;

  const pendingEscalations = escalations.filter((e) => e.status === "pending");
  const providerBadge = activeProviderBadge(providers);
  const inspectedEmployee =
    modal?.kind === "employee" ? employees.find((e) => e.id === modal.employeeId) ?? null : null;

  return (
    <div className="viewport-root">
      {/* 3D World Canvas */}
      <div
        ref={mountRef}
        className="canvas-mount"
        onDoubleClick={() => {
          if (!modal) worldRef.current?.lockPointer();
        }}
      />

      {/* Top HUD */}
      <header className="hud-top">
        <div className="hud-brand">
          <div className="brand-row">
            <h1 className="brand-title">Founder House</h1>
            <span className={`provider-pill ${providerBadge.isDemo ? "demo" : ""}`}>
              {providerBadge.label}
            </span>
          </div>
          <div className="controls-hint">
            <span>
              <span className="kbd">WASD</span> walk
            </span>
            <span>
              <span className="kbd">Drag / 2xClick</span> look
            </span>
            <span>
              <span className="kbd">V</span> {cameraMode === "fps" ? "FPS" : "3rd Person"}
            </span>
            <span>
              <span className="kbd">E</span> interact
            </span>
          </div>
        </div>

        <nav className="hud-actions" aria-label="CEO Office Tools">
          <button className="hud-btn" onClick={() => setModal({ kind: "board" })}>
            <ClipboardList size={15} />
            Board
            <span className="badge-count">{tasks.length}</span>
            <span className="kbd">B</span>
          </button>

          <button className="hud-btn" onClick={() => setModal({ kind: "models" })}>
            <Cpu size={15} />
            Models
            <span className="badge-count">{models.length}</span>
            <span className="kbd">M</span>
          </button>

          <button className="hud-btn" onClick={() => setModal({ kind: "team" })}>
            <Users size={15} />
            Team
            <span className="badge-count">{employees.length}</span>
            <span className="kbd">T</span>
          </button>

          <button
            className={`hud-btn ${pendingEscalations.length > 0 ? "alert" : ""}`}
            onClick={() => setModal({ kind: "escalations" })}
          >
            <AlertTriangle size={15} />
            Escalations
            <span className="badge-count">{pendingEscalations.length}</span>
            <span className="kbd">X</span>
          </button>

          <button className="hud-btn" onClick={() => setModal({ kind: "providers" })}>
            <KeyRound size={15} />
            Providers
            <span className="kbd">K</span>
          </button>

          <button
            className="hud-btn"
            onClick={() => worldRef.current?.toggleCameraMode()}
            title="Toggle First-Person / Third-Person View"
          >
            <Eye size={15} />
            {cameraMode === "fps" ? "FPS" : "3rd"}
            <span className="kbd">V</span>
          </button>
        </nav>
      </header>

      {/* Center Crosshair & Look-at Prompt */}
      {!modal && <div className={`crosshair ${target ? "active" : ""}`} />}

      {!modal && target && (
        <button
          className="target-prompt"
          onClick={() => worldRef.current?.triggerCurrentInteraction()}
        >
          <span className="kbd">E</span>
          {target.kind === "board" || target.kind === "model_table"
            ? `Open ${target.label}`
            : `Inspect ${target.label}`}
        </button>
      )}

      {!modal && !pointerLocked && (
        <div className="pointer-banner">
          Drag mouse to look around · Double-click canvas for FPS mouse lock · ESC releases cursor
        </div>
      )}

      {/* Toasts */}
      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.level}`}>
            {t.text}
          </div>
        ))}
      </div>

      {/* Bottom HUD: Office Chatter + CEO Voice / Shout Dock */}
      <footer className="hud-bottom">
        <div className="chatter-feed">
          <div className="chatter-header">
            <span>Live Office Chatter</span>
            <span>{comms.length} events</span>
          </div>
          <div className="chatter-list">
            {comms.length === 0 ? (
              <div className="chatter-item" style={{ color: "var(--ink-muted)" }}>
                Walk to the Kanban board ahead and pin a Post-it note to start the team!
              </div>
            ) : (
              comms
                .slice(-5)
                .reverse()
                .map((c) => (
                  <div key={c.id} className={`chatter-item ${c.kind}`}>
                    <strong>
                      {c.fromName} → {c.toName}:
                    </strong>{" "}
                    {c.message}
                  </div>
                ))
            )}
          </div>
        </div>

        <form
          className="voice-dock"
          onSubmit={(e) => handleTalkSubmit(e, nearby ? "proximity" : "shout")}
        >
          <div className="voice-meta">
            <span>
              {nearby
                ? `In earshot: ${nearby.employee.name} (${nearby.distance.toFixed(1)}m)`
                : "Walk within 6m to talk, or Shout to all"}
            </span>
            <button
              type="button"
              className="btn sm"
              style={{ minHeight: 24, padding: "0 8px" }}
              onClick={() => setTtsEnabled((v) => !v)}
              title="Toggle spoken employee replies (TTS)"
            >
              {ttsEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
              {ttsEnabled ? "Voice Replies ON" : "Voice Replies OFF"}
            </button>
          </div>

          <div className="voice-row">
            <button
              type="button"
              className={`btn ${recordingMode === "proximity" ? "recording" : ""}`}
              onClick={() => void toggleVoiceCapture("proximity")}
              title="Voice talk to nearby employee [F]"
            >
              {recordingMode === "proximity" ? <MicOff size={15} /> : <Mic size={15} />}
              Talk <span className="kbd">F</span>
            </button>

            <input
              className="voice-input"
              placeholder={
                nearby
                  ? `Say something to ${nearby.employee.name}, or Shout to the whole house...`
                  : "Type a house-wide CEO Shout or walk near an agent..."
              }
              value={talkText}
              onChange={(e) => setTalkText(e.target.value)}
            />

            {nearby && (
              <button
                type="button"
                className="btn teal"
                disabled={!talkText.trim()}
                onClick={(e) => handleTalkSubmit(e, "proximity")}
              >
                <Send size={14} /> Say
              </button>
            )}

            <button
              type="button"
              className={`btn ${recordingMode === "shout" ? "recording" : "primary"}`}
              onClick={(e) => {
                if (talkText.trim()) {
                  handleTalkSubmit(e, "shout");
                } else {
                  void toggleVoiceCapture("shout");
                }
              }}
              title="Shout to all employees across the house [G]"
            >
              <Megaphone size={15} />
              Shout <span className="kbd">G</span>
            </button>
          </div>
        </form>
      </footer>

      {/* Active Floating Windows */}
      {modal?.kind === "board" && (
        <KanbanModal
          tasks={tasks}
          employees={employees}
          onClose={() => setModal(null)}
          onInspectEmployee={(id) => setModal({ kind: "employee", employeeId: id })}
          onOpenEscalations={() => setModal({ kind: "escalations" })}
        />
      )}

      {modal?.kind === "models" && (
        <ModelTableModal
          models={models}
          employees={employees}
          providers={providers}
          onClose={() => setModal(null)}
          onOpenProviders={() => setModal({ kind: "providers" })}
        />
      )}

      {modal?.kind === "team" && (
        <TeamModal
          employees={employees}
          models={models}
          onClose={() => setModal(null)}
          onInspectEmployee={(id) => setModal({ kind: "employee", employeeId: id })}
        />
      )}

      {modal?.kind === "escalations" && (
        <EscalationsModal
          escalations={escalations}
          tasks={tasks}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.kind === "providers" && (
        <ProvidersModal config={providers} onClose={() => setModal(null)} />
      )}

      {inspectedEmployee && (
        <EmployeeWindow
          employee={inspectedEmployee}
          employees={employees}
          tasks={tasks}
          models={models}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
