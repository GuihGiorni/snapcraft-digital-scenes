import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { openBus, type BusMessage, type SurvivalStats } from "@/events/bus";
import { PhaserHost } from "@/game/PhaserHost";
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
  validateSearch: z.object({ transparent: z.boolean().default(false).catch(false) }),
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
  const { transparent } = Route.useSearch();
  const scale = useFitScale();
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(DEFAULT_VOICE);
  const voice = useVoice(voiceSettings);
  const brain = useKaiBrain();
  const [emotion, setEmotion] = useState<KaiEmotion>("idle");
  const [lastLine, setLastLine] = useState<string | null>("Sistemas online. Apocalipse carregado. Bora vencer isso.");
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [stats, setStats] = useState<SurvivalStats>({ health: 82, hunger: 46, thirst: 63, survival: 71 });

  // Keep latest values for the bus handler.
  const live = useRef({ voice, brain, events, viewers });
  live.current = { voice, brain, events, viewers };

  useEffect(() => {
    const bus = openBus((m: BusMessage) => {
      const { voice: v, brain: b } = live.current;
      if (m.kind === "say") {
        setEmotion(m.emotion);
        setLastLine(m.text);
        v.say(m.text, m.emotion);
      } else if (m.kind === "emotion") setEmotion(m.emotion);
      else if (m.kind === "voice") setVoiceSettings(m.settings);
      else if (m.kind === "stats") setStats(m.stats);
      else if (m.kind === "queue") {
        if (m.action === "skip") v.skip();
        if (m.action === "clear") v.clear();
        if (m.action === "pause") v.setPaused(true);
        if (m.action === "resume") v.setPaused(false);
      } else if (m.kind === "event") {
        const nextEvents = [...live.current.events, m.event].slice(-10);
        const nextViewers = applyViewerEvent(live.current.viewers, m.event);
        setEvents(nextEvents);
        setViewers(nextViewers);
        if (m.react) {
          void b
            .request({
              mode: "event",
              event: m.event,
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
      }
    });
    return () => bus.close();
  }, []);

  const speaking = voice.state.speaking;
  const text = voice.state.current?.text ?? lastLine;

  return (
    <div className={`fixed inset-0 flex items-center justify-center overflow-hidden ${transparent ? "bg-transparent" : "bg-black"}`}>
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

        <div className="mx-12 mt-8 border-4 border-border" style={{ height: 860 }}>
          <PhaserHost width={W - 104} height={852} />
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
            <StatBars stats={stats} demo />
          </section>
          <section className="flex flex-col gap-4">
            <div className="flex-1 border-2 border-border bg-card p-5">
              <h2 className="mb-3 font-display text-[26px] text-toxic">ACONTECIMENTOS</h2>
              <ul className="space-y-2 text-[24px]" data-testid="recent-events">
                {events.length === 0 && <li className="text-muted-foreground">Nada aconteceu... ainda.</li>}
                {[...events].reverse().slice(0, 5).map((e) => (
                  <li key={e.at}>
                    › {EVENT_LABELS[e.type]}
                    {e.viewer && <span className="text-alert"> — {e.viewer}</span>}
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
