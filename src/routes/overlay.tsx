import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import type { BusEnvelope, SurvivalStats } from "@/events/bus";
import { BusStatusBadge } from "@/events/BusStatusBadge";
import { useBus } from "@/events/useBus";
import { GameBridge } from "@/game/bridge";
import { PhaserHost } from "@/game/PhaserHost";
import { WORLD_EVENT_LABELS, type GameSnapshot } from "@/game/types";
import { PHASE_LABELS } from "@/game/world/clock";
import { WEATHER_LABELS } from "@/game/world/weather";
import { KaiAvatar } from "@/kai/KaiAvatar";
import { SpeechBubble } from "@/kai/SpeechBubble";
import { applyViewerEvent, memoryFromEvent } from "@/kai/session-memory";
import { DEFAULT_PERSONALITY, EVENT_LABELS, type GameEvent, type KaiEmotion, type Viewer } from "@/kai/types";
import { useKaiBrain } from "@/kai/useKaiBrain";
import { StatBars } from "@/overlay/StatBars";
import { DEFAULT_VOICE, useVoice, type VoiceSettings } from "@/voice/useVoice";

const W = 1080;
const H = 1920;

export const Route = createFileRoute("/overlay")({
  validateSearch: z.object({
    transparent: z.boolean().default(false).catch(false),
    live: z.boolean().optional().catch(undefined),
  }),
  head: () => ({
    meta: [
      { title: "Overlay — Dead Days" },
      { name: "description", content: "Overlay vertical 9:16 do Dead Days para usar como Browser Source no OBS." },
      { property: "og:title", content: "Overlay — Dead Days" },
      { property: "og:description", content: "Transmissão vertical com o KAI-0 como protagonista." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Overlay,
});

function useFitScale() {
  const [scale, setScale] = useState(0.3);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return scale;
}

function Overlay() {
  const { transparent, live: liveMode } = Route.useSearch();
  const scale = useFitScale();
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(DEFAULT_VOICE);
  const voice = useVoice(voiceSettings);
  const brain = useKaiBrain();
  const [emotion, setEmotion] = useState<KaiEmotion>("idle");
  const [lastLine, setLastLine] = useState<string | null>("Sistemas online. Apocalipse carregado. Bora vencer isso.");
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [stats, setStats] = useState<SurvivalStats>({ health: 82, hunger: 46, thirst: 63, survival: 71 });
  const [audioReady, setAudioReady] = useState(false);
  const bridge = useMemo(() => new GameBridge(), []);
  const [world, setWorld] = useState<GameSnapshot | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const liveStarted = useRef(false);
  const worldReady = world !== null;

  useEffect(() => {
    if (!liveMode) {
      liveStarted.current = false;
      return;
    }
    if (!worldReady || liveStarted.current) return;
    liveStarted.current = true;
    bridge.command({ cmd: "autonomy", on: true });
  }, [bridge, liveMode, worldReady]);

  // Keep latest values for the bus handler.
  const live = useRef({ voice, brain, events, viewers });
  live.current = { voice, brain, events, viewers };

  function react(event: GameEvent, nextEvents: GameEvent[], nextViewers: Viewer[]) {
    void live.current.brain
      .request({
        mode: "event",
        event,
        history: [],
        viewers: nextViewers,
        recentEvents: nextEvents,
        memory: nextEvents.map(memoryFromEvent),
        personality: DEFAULT_PERSONALITY,
      })
      .then((r) => {
        if (!r.ok) return;
        setEmotion(r.emotion);
        setLastLine(r.speech);
        live.current.voice.say(r.speech, r.emotion);
      });
  }

  const bus = useBus("overlay", (m: BusEnvelope) => {
    const v = live.current.voice;
    switch (m.type) {
      case "KAI_SPEECH":
        setEmotion(m.payload.emotion);
        setLastLine(m.payload.text);
        v.say(m.payload.text, m.payload.emotion);
        break;
      case "KAI_EMOTION":
        setEmotion(m.payload.emotion);
        break;
      case "STATUS_UPDATE":
        setStats(m.payload.stats);
        break;
      case "VOICE_EVENT": {
        const p = m.payload;
        if (p.action === "settings") setVoiceSettings(p.settings);
        else if (p.action === "skip") v.skip();
        else if (p.action === "clear") v.clear();
        else if (p.action === "pause") v.setPaused(true);
        else if (p.action === "resume") v.setPaused(false);
        break;
      }
      case "GAME_EVENT":
      case "SPECTATOR_EVENT": {
        const ev = m.payload.event;
        const prev = live.current.events.filter((e) => e.at !== ev.at);
        const nextEvents = [...prev, ev].slice(-10);
        const nextViewers = m.type === "SPECTATOR_EVENT" && m.payload.viewers ? m.payload.viewers : applyViewerEvent(live.current.viewers, ev);
        setEvents(nextEvents);
        setViewers(nextViewers);
        live.current = { ...live.current, events: nextEvents, viewers: nextViewers };
        if (m.payload.react) react(ev, nextEvents, nextViewers);
        break;
      }
      case "GAME_COMMAND":
        if (m.payload.command.cmd === "info") setShowInfo(m.payload.command.on);
        else bridge.command(m.payload.command);
        break;
      case "STATE_SNAPSHOT": {
        const p = m.payload;
        if (p.lastLine) setLastLine(p.lastLine);
        if (p.emotion) setEmotion(p.emotion);
        if (p.events) setEvents(p.events);
        if (p.viewers) setViewers(p.viewers);
        if (p.stats) setStats(p.stats);
        break;
      }
      default:
        break;
    }
  });

  // Initial sync: ask any open lab/admin for the current state.
  const { send } = bus;
  useEffect(() => {
    send("STATE_REQUEST", {});
    const t = setTimeout(() => send("STATE_REQUEST", {}), 1500);
    return () => clearTimeout(t);
  }, [send]);

  const latestWorld = useRef<GameSnapshot | null>(null);
  const lastNarration = useRef(0);
  const narrationCount = useRef(0);
  const narrationHour = useRef(Date.now());
  const pending = useRef<string | null>(null);
  useEffect(() => {
    let active = true;
    const timer = setInterval(() => {
      const snap = latestWorld.current;
      const now = Date.now();
      const current = live.current;
      if (!snap?.survival.autonomy || current.brain.thinking || current.voice.state.speaking || now - lastNarration.current < 60000) return;
      lastNarration.current = now;
      const recentWorldEvent = pending.current;
      const context = `Dia ${snap.clock.day}, ${snap.location}. Vida ${snap.combat.health}, fome ${snap.survival.hunger}, sede ${snap.survival.thirst}. Objetivo: ${snap.survival.label}. ${recentWorldEvent ?? ""}`.slice(0, 200);
      pending.current = null;
      const fallback = () => {
        if (!active) return;
        const line = `Dia ${snap.clock.day}. ${snap.survival.reason}. Ainda não desisti desse apocalipse.`;
        setLastLine(line);
        setEmotion("talking");
        live.current.voice.say(line, "talking");
      };
      if (liveMode) {
        const line = [recentWorldEvent, `Dia ${snap.clock.day}. Meu objetivo: ${snap.survival.label}. ${snap.survival.reason}`]
          .filter(Boolean)
          .join(" ");
        setLastLine(line);
        setEmotion("talking");
        current.voice.say(line, "talking");
        return;
      }
      if (now - narrationHour.current >= 3600000) {
        narrationHour.current = now;
        narrationCount.current = 0;
      }
      if (narrationCount.current >= 30) { fallback(); return; }
      narrationCount.current++;
      void current.brain.request({
        mode: "spontaneous", history: [], viewers: current.viewers,
        recentEvents: current.events, memory: [...current.events.map(memoryFromEvent), context],
        personality: DEFAULT_PERSONALITY,
      }).then((result) => {
        if (!active) return;
        if (!result.ok) { fallback(); return; }
        setLastLine(result.speech);
        setEmotion(result.emotion);
        live.current.voice.say(result.speech, result.emotion);
      }).catch(fallback);
    }, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [liveMode]);

  // Game -> page: keep the latest world state and share it on the bus once per second.
  const lastShared = useRef(0);
  useEffect(() => {
    bridge.onSnapshot = (snap) => {
      latestWorld.current = snap;
      setWorld(snap);
      const now = Date.now();
      if (now - lastShared.current >= 1000) {
        lastShared.current = now;
        send("GAME_SNAPSHOT", { snapshot: snap });
      }
    };
    bridge.onWorldEvent = (event) => {
      pending.current = `${WORLD_EVENT_LABELS[event.type]} em ${event.location}. ${event.reason ?? ""}`;
      send("WORLD_EVENT", { event });
    };
    return () => { bridge.onSnapshot = null; bridge.onWorldEvent = null; };
  }, [bridge, send]);

  // Report speaking state so the lab can show it.
  const speakingNow = voice.state.speaking;
  useEffect(() => {
    send("VOICE_EVENT", { action: "speaking", speaking: speakingNow });
    if (speakingNow) setAudioReady(true);
  }, [speakingNow, send]);

  function unlockAudio() {
    if ("speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
    setAudioReady(true);
  }

  const speaking = voice.state.speaking;
  const text = voice.state.current?.text ?? lastLine;

  return (
    <div className={`fixed inset-0 flex items-center justify-center overflow-hidden ${transparent ? "bg-transparent" : "bg-black"}`}>
      {!transparent && (
        <div className="fixed left-2 top-2 z-10 flex flex-col items-start gap-2 bg-background/80 p-2 text-foreground">
          <BusStatusBadge status={bus.status} peers={bus.peers} log={bus.log} />
          {!audioReady && voice.usingRealVoice && (
            <button type="button" onClick={unlockAudio} className="border border-toxic px-2 py-1 text-xs text-toxic">
              Ativar áudio
            </button>
          )}
        </div>
      )}
      <div
        className={`relative flex flex-col text-foreground ${transparent ? "" : "bg-background"}`}
        style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: "center", flex: "none" }}
        data-testid="overlay-stage"
      >
        <header className="flex items-center justify-between px-12 pt-10">
          <h1 className="font-display text-[88px] leading-none text-toxic" style={{ textShadow: "var(--glow-toxic)" }}>
            DEAD DAYS
          </h1>
          <span className="border-4 border-danger px-4 py-2 font-display text-[28px] text-danger">AO VIVO</span>
        </header>

        <div className="relative mx-12 mt-8 border-4 border-border" style={{ height: 860 }}>
          <PhaserHost width={W - 104} height={852} bridge={bridge} />
          {world && (
            <div className="pointer-events-none absolute left-4 top-4 space-y-1 font-display text-[26px]" data-testid="world-hud" data-map={world.map} data-px={world.position.x} data-tx={world.position.tileX} data-ty={world.position.tileY} data-weather={world.weather} data-phase={world.clock.phase}>
              <p className="w-fit bg-background/75 px-3 py-1 text-toxic">{world.location}</p>
              <p className="w-fit bg-background/75 px-3 py-1 text-[22px] text-foreground">
                DIA {world.clock.day} · {world.clock.time} {PHASE_LABELS[world.clock.phase]} · {WEATHER_LABELS[world.weather]}
              </p>
              <p className="w-fit bg-background/75 px-3 py-1 text-[22px] text-foreground" data-testid="combat-hud" data-health={world.combat.health} data-zombies={world.combat.zombies} data-chasing={world.combat.chasing}>
                INTEGRIDADE {Math.round(world.combat.health)}/{world.combat.maxHealth}
                {world.combat.chasing > 0 && <span className="text-danger"> · PERSEGUIDO</span>}
              </p>
              <p className="w-fit max-w-[860px] bg-background/75 px-3 py-1 text-[22px]" data-testid="survival-hud" data-goal={world.survival.goal} data-autonomy={world.survival.autonomy}>
                <span className={world.survival.goal === "FLEE" && world.survival.autonomy ? "text-danger" : "text-alert"}>{world.survival.label}</span>
                {world.survival.autonomy && <span className="text-[18px] text-muted-foreground"> · {world.survival.reason}</span>}
              </p>
              {showInfo && (
                <p className="w-fit bg-background/75 px-3 py-1 font-mono text-[20px] text-alert" data-testid="world-debug">
                  X {world.position.x} Y {world.position.y} (tile {world.position.tileX},{world.position.tileY}) · {world.scene.fps} FPS · {world.combat.zombies} zumbis
                </p>
              )}
            </div>
          )}
        </div>

        <div className="mx-12 mt-8 grid grid-cols-[300px_minmax(0,1fr)] items-start gap-6">
          <KaiAvatar emotion={emotion} speaking={speaking} mouth={voice.mouth} size={300} />
          <div className="space-y-4">
            <SpeechBubble text={text} speaking={speaking} className="text-[34px]" />
            {brain.thinking && <p className="animate-pulse text-[24px] text-muted-foreground">KAI está pensando...</p>}
          </div>
        </div>

        <div className="mx-12 mt-8 grid flex-1 grid-cols-2 gap-6 pb-10">
          <section className="border-2 border-border bg-card p-5">
            <h2 className="mb-4 font-display text-[26px] text-toxic">STATUS</h2>
            {world ? (
              <>
                <StatBars stats={{ health: world.combat.health, hunger: world.survival.hunger, thirst: world.survival.thirst, survival: Math.round((world.combat.health + (100 - world.survival.hunger) + (100 - world.survival.thirst)) / 3) }} demo={false} />
                <p className="mt-3 font-display text-[22px]" data-testid="inventory-hud">
                  COMIDA {world.survival.inventory.comida} · ÁGUA {world.survival.inventory.agua} · KITS {world.survival.inventory.kit}
                </p>
              </>
            ) : (
              <StatBars stats={stats} demo />
            )}
          </section>
          <section className="flex flex-col gap-4">
            <div className="flex-1 border-2 border-border bg-card p-5">
              <h2 className="mb-3 font-display text-[26px] text-toxic">ACONTECIMENTOS</h2>
              <ul className="space-y-2 text-[24px]" data-testid="recent-events">
                {events.length === 0 && <li className="text-muted-foreground">Nada aconteceu... ainda.</li>}
                {[...events].reverse().slice(0, 5).map((e) => (
                  <li key={e.at}>
                    › {EVENT_LABELS[e.type]}
                    {e.viewer && (
                      <span className="text-alert">
                        {" "}— {e.viewer}
                        {(() => {
                          const v = viewers.find((x) => x.name.toLowerCase() === e.viewer?.toLowerCase());
                          return v ? ` (+${v.helps}/-${v.sabotages})` : "";
                        })()}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-2 border-dashed border-border p-5 text-[22px] text-muted-foreground">
              Chat e interações chegam na próxima fase.
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
