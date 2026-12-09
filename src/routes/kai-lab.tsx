import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { BusStatusBadge } from "@/events/BusStatusBadge";
import { useBus } from "@/events/useBus";
import { KaiAvatar } from "@/kai/KaiAvatar";
import { SpeechBubble } from "@/kai/SpeechBubble";
import { addMemory, applyViewerEvent, memoryFromEvent } from "@/kai/session-memory";
import {
  DEFAULT_PERSONALITY,
  EMOTIONS,
  EMOTION_LABELS,
  EVENT_LABELS,
  GAME_EVENT_TYPES,
  type ChatMessage,
  type GameEvent,
  type GameEventType,
  type KaiEmotion,
  type KaiRequest,
  type Personality,
  type Viewer,
} from "@/kai/types";
import { useKaiBrain } from "@/kai/useKaiBrain";
import { QueueControls } from "@/voice/QueueControls";
import { DEFAULT_VOICE, useVoice, type VoiceSettings } from "@/voice/useVoice";
import { VoicePanel } from "@/voice/VoicePanel";

export const Route = createFileRoute("/kai-lab")({
  head: () => ({
    meta: [
      { title: "Laboratório do KAI-0 — Dead Days" },
      { name: "description", content: "Converse com o KAI-0, simule acontecimentos e teste a voz da IA protagonista de Dead Days." },
      { property: "og:title", content: "Laboratório do KAI-0 — Dead Days" },
      { property: "og:description", content: "Teste a personalidade, a memória e a voz do KAI-0." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: KaiLab,
});

const VIEWER_EVENTS: GameEventType[] = ["viewer_help", "viewer_sabotage"];

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-2 border-border bg-card p-4">
      <h2 className="mb-3 font-display text-sm text-toxic">{title}</h2>
      {children}
    </section>
  );
}

function KaiLab() {
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(DEFAULT_VOICE);
  const voice = useVoice(voiceSettings);
  const brain = useKaiBrain();

  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [speaker, setSpeaker] = useState("");
  const [viewers, setViewers] = useState<Viewer[]>([
    { name: "LuanaZ", helps: 3, sabotages: 0 },
    { name: "TrollDoBairro", helps: 0, sabotages: 4 },
  ]);
  const [newViewer, setNewViewer] = useState("");
  const [eventViewer, setEventViewer] = useState("LuanaZ");
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [memory, setMemory] = useState<string[]>([]);
  const [memInput, setMemInput] = useState("");
  const [personality, setPersonality] = useState<Personality>(DEFAULT_PERSONALITY);
  const [emotion, setEmotion] = useState<KaiEmotion>("idle");
  const [forced, setForced] = useState<KaiEmotion | null>(null);
  const [lastLine, setLastLine] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const snap = useRef({ lastLine, emotion, forced, events, viewers });
  snap.current = { lastLine, emotion, forced, events, viewers };
  const bus = useBus("lab", (m) => {
    if (m.type === "STATE_REQUEST") {
      const c = snap.current;
      bus.send("STATE_SNAPSHOT", { lastLine: c.lastLine, emotion: c.forced ?? c.emotion, events: c.events, viewers: c.viewers });
    }
  });

  useEffect(() => {
    const saved = localStorage.getItem("kai-voice");
    if (saved) {
      try {
        setVoiceSettings({ ...DEFAULT_VOICE, ...(JSON.parse(saved) as Partial<VoiceSettings>) });
      } catch {
        /* ignore bad storage */
      }
    }
  }, []);
  useEffect(() => localStorage.setItem("kai-voice", JSON.stringify(voiceSettings)), [voiceSettings]);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [history]);

  const speaking = voice.state.speaking;
  const currentText = voice.state.current?.text ?? lastLine;

  function deliver(text: string, emo: KaiEmotion, localOnly = false) {
    setEmotion(emo);
    setLastLine(text);
    setHistory((h) => [...h, { role: "kai" as const, text }].slice(-40));
    // When an overlay is open it plays the audio, so the same line is not spoken twice.
    if (!bus.overlayOnline || localOnly) voice.say(text, emo);
    if (!localOnly) bus.send("KAI_SPEECH", { text, emotion: emo });
  }

  function baseRequest(mode: KaiRequest["mode"]): KaiRequest {
    return {
      mode,
      history: history.slice(-20),
      viewers,
      recentEvents: events.slice(-10),
      memory,
      personality,
    };
  }

  async function sendMessage() {
    const text = input.trim().slice(0, 300);
    if (!text) return;
    const label = speaker ? `${speaker}: ${text}` : text;
    const req: KaiRequest = { ...baseRequest("reply"), userMessage: text, ...(speaker ? { speaker } : {}) };
    const r = await brain.request(req);
    if (!r.ok) return;
    setInput("");
    setHistory((h) => [...h, { role: "user" as const, text: label }].slice(-40));
    deliver(r.speech, r.emotion);
  }

  async function spontaneous() {
    const r = await brain.request(baseRequest("spontaneous"));
    if (r.ok) deliver(r.speech, r.emotion);
  }

  async function fireEvent(type: GameEventType) {
    const isViewer = VIEWER_EVENTS.includes(type);
    const ev: GameEvent = { type, at: Date.now(), ...(isViewer && eventViewer ? { viewer: eventViewer } : {}) };
    const nextViewers = applyViewerEvent(viewers, ev);
    const nextEvents = [...events, ev].slice(-10);
    const nextMemory = addMemory(memory, memoryFromEvent(ev));
    setViewers(nextViewers);
    setEvents(nextEvents);
    setMemory(nextMemory);
    if (isViewer) bus.send("SPECTATOR_EVENT", { event: ev, react: false, viewers: nextViewers });
    else bus.send("GAME_EVENT", { event: ev, react: false });
    const r = await brain.request({ ...baseRequest("event"), event: ev, viewers: nextViewers, recentEvents: nextEvents, memory: nextMemory });
    if (r.ok) deliver(r.speech, r.emotion);
  }

  function testVoice() {
    deliver("Teste de voz. Aqui é o KAI-0, a melhor IA de sobrevivência que esse apocalipse já viu.", "happy", true);
  }

  const shownEmotion = forced ?? emotion;
  function forceEmotion(e: KaiEmotion | null) {
    setForced(e);
    bus.send("KAI_EMOTION", { emotion: e ?? emotion });
  }

  return (
    <div className="min-h-screen bg-background p-4 text-foreground md:p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl text-toxic">LABORATÓRIO DO KAI-0</h1>
        <BusStatusBadge status={bus.status} peers={bus.peers} log={bus.log} />
        <nav className="flex gap-3 text-sm">
          <Link to="/" className="underline">Início</Link>
          <Link to="/overlay" search={{ transparent: false }} className="underline">Overlay</Link>
          <Link to="/admin" className="underline">Admin</Link>
        </nav>
      </header>

      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel title="KAI-0">
            <div className="flex flex-col items-center gap-4">
              <KaiAvatar emotion={shownEmotion} speaking={speaking} mouth={voice.mouth} />
              <SpeechBubble text={currentText} speaking={speaking} className="w-full" />
              {!voice.usingRealVoice && <p className="text-xs text-alert">Voz desligada ou indisponível: modo só texto.</p>}
              {bus.overlayOnline && <p className="text-xs text-muted-foreground">Overlay aberto: a voz toca lá (o "Testar voz" continua tocando aqui).</p>}
            </div>
          </Panel>
          <Panel title="ESTADOS VISUAIS">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={forced === null ? "default" : "secondary"} onClick={() => forceEmotion(null)}>Automático</Button>
              {EMOTIONS.map((e) => (
                <Button key={e} size="sm" variant={forced === e ? "default" : "secondary"} onClick={() => forceEmotion(e)}>
                  {EMOTION_LABELS[e]}
                </Button>
              ))}
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="CONVERSA">
            <div ref={logRef} className="mb-3 h-80 space-y-2 overflow-y-auto border border-border bg-background p-3 text-sm" data-testid="chat-log">
              {history.length === 0 && <p className="text-muted-foreground">Mande uma mensagem ou peça para o KAI puxar assunto.</p>}
              {history.map((m, i) => (
                <p key={i} className={m.role === "kai" ? "text-toxic" : ""}>
                  <strong>{m.role === "kai" ? "KAI-0" : "Pessoa"}:</strong> {m.text}
                </p>
              ))}
              {brain.thinking && <p className="animate-pulse text-muted-foreground">KAI está pensando...</p>}
            </div>
            <form
              className="grid gap-2 sm:grid-cols-[150px_minmax(0,1fr)_auto]"
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
            >
              <select aria-label="Quem fala" className="border border-input bg-background p-2 text-sm" value={speaker} onChange={(e) => setSpeaker(e.target.value)}>
                <option value="">Você</option>
                {viewers.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
              </select>
              <Input aria-label="Mensagem para o KAI" maxLength={300} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Fale com o KAI..." />
              <Button type="submit" disabled={brain.thinking || !input.trim()}>Enviar</Button>
            </form>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => void spontaneous()} disabled={brain.thinking}>KAI, fale algo</Button>
              <Button variant="secondary" onClick={() => setHistory([])} disabled={history.length === 0}>Limpar conversa</Button>
            </div>
            {brain.error && <p className="mt-2 text-sm text-danger" role="alert">{brain.error}</p>}
          </Panel>

          <Panel title="ACONTECIMENTOS DO JOGO (SIMULADOS)">
            <div className="mb-3 flex items-center gap-2 text-sm">
              <Label htmlFor="ev-viewer">Espectador dos eventos de ajuda/sabotagem</Label>
              <select id="ev-viewer" className="border border-input bg-background p-1" value={eventViewer} onChange={(e) => setEventViewer(e.target.value)}>
                {viewers.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              {GAME_EVENT_TYPES.map((t) => (
                <Button key={t} size="sm" variant="outline" disabled={brain.thinking} onClick={() => void fireEvent(t)}>
                  {EVENT_LABELS[t]}
                </Button>
              ))}
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="ESPECTADORES CONHECIDOS">
            <ul className="mb-3 space-y-1 text-sm">
              {viewers.map((v) => (
                <li key={v.name} className="flex justify-between">
                  <span>{v.name}</span>
                  <span className="text-muted-foreground">+{v.helps} / -{v.sabotages}</span>
                </li>
              ))}
            </ul>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const n = newViewer.trim().slice(0, 40);
                if (!n || viewers.some((v) => v.name.toLowerCase() === n.toLowerCase())) return;
                setViewers((vs) => [...vs, { name: n, helps: 0, sabotages: 0 }].slice(-10));
                setNewViewer("");
              }}
            >
              <Input aria-label="Novo espectador" value={newViewer} maxLength={40} onChange={(e) => setNewViewer(e.target.value)} placeholder="Nome" />
              <Button type="submit" variant="secondary" disabled={!newViewer.trim()}>Adicionar</Button>
            </form>
          </Panel>

          <Panel title="MEMÓRIA DA SESSÃO">
            <ul className="mb-3 max-h-40 space-y-1 overflow-y-auto text-sm" data-testid="memory-list">
              {memory.length === 0 && <li className="text-muted-foreground">Vazia.</li>}
              {memory.map((m) => <li key={m}>• {m}</li>)}
            </ul>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setMemory((m) => addMemory(m, memInput));
                setMemInput("");
              }}
            >
              <Input aria-label="Novo fato para a memória" value={memInput} maxLength={200} onChange={(e) => setMemInput(e.target.value)} placeholder="Ex.: LuanaZ prometeu um kit médico" />
              <Button type="submit" variant="secondary" disabled={!memInput.trim()}>Lembrar</Button>
            </form>
            <Button className="mt-2" size="sm" variant="outline" onClick={() => { setMemory([]); setEvents([]); }} disabled={memory.length === 0 && events.length === 0}>
              Limpar memória
            </Button>
          </Panel>

          <Panel title="PERSONALIDADE">
            <div className="space-y-4 text-sm">
              <div className="space-y-2">
                <Label>Sarcasmo: {personality.sarcasm}/10</Label>
                <Slider min={0} max={10} step={1} value={[personality.sarcasm]} onValueChange={(v) => setPersonality({ ...personality, sarcasm: v[0] ?? personality.sarcasm })} />
              </div>
              <div className="space-y-2">
                <Label>Drama: {personality.drama}/10</Label>
                <Slider min={0} max={10} step={1} value={[personality.drama]} onValueChange={(v) => setPersonality({ ...personality, drama: v[0] ?? personality.drama })} />
              </div>
              <div className="space-y-2">
                <Label>Tamanho máximo da fala: {personality.maxChars} caracteres</Label>
                <Slider min={60} max={280} step={10} value={[personality.maxChars]} onValueChange={(v) => setPersonality({ ...personality, maxChars: v[0] ?? personality.maxChars })} />
              </div>
            </div>
          </Panel>

          <Panel title="VOZ">
            <VoicePanel settings={voiceSettings} onChange={setVoiceSettings} ptVoices={voice.ptVoices} supported={voice.supported} />
            <div className="mt-4 space-y-3">
              <Button onClick={testVoice} variant="secondary">Testar voz</Button>
              <QueueControls state={voice.state} onSkip={voice.skip} onClear={voice.clear} onPause={voice.setPaused} />
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
