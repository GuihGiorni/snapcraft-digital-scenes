import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { DEV_TOOLS } from "@/game/devtools";
import { GOAL_LABELS } from "@/game/survivor/decide";
import { ITEM_LABELS } from "@/game/survivor/needs";
import { WORLD_EVENT_LABELS, type GameCommand, type GameSnapshot, type WorldEvent } from "@/game/types";
import { MAX_ACTIVE_ZOMBIES, ZOMBIE_KINDS, ZOMBIE_STATS } from "@/game/zombies/config";
import { PHASE_LABELS } from "@/game/world/clock";
import { WEATHERS, WEATHER_LABELS } from "@/game/world/weather";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { SurvivalStats } from "@/events/bus";
import { BusStatusBadge } from "@/events/BusStatusBadge";
import { useBus } from "@/events/useBus";
import { EVENT_LABELS, GAME_EVENT_TYPES, type GameEventType } from "@/kai/types";
import { DEFAULT_VOICE, type VoiceSettings } from "@/voice/useVoice";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Painel de controle — Dead Days" },
      { name: "description", content: "Controle a voz do KAI-0 e envie acontecimentos ao overlay do Dead Days." },
      { property: "og:title", content: "Painel de controle — Dead Days" },
      { property: "og:description", content: "Controles da transmissão do Dead Days." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Admin,
});

const NEXT = ["Pagamentos Pix (Sandbox)", "Chat, moderação e votações", "Fila central de eventos", "Histórico de partidas", "Survivor AI e necessidades reais"];

function Admin() {
  const [voice, setVoice] = useState<VoiceSettings>(DEFAULT_VOICE);
  const [stats, setStats] = useState<SurvivalStats>({ health: 82, hunger: 46, thirst: 63, survival: 71 });
  const [react, setReact] = useState(true);
  const [viewer, setViewer] = useState("LuanaZ");
  const [line, setLine] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const [world, setWorld] = useState<GameSnapshot | null>(null);
  const [colliders, setColliders] = useState(false);
  const [info, setInfo] = useState(false);
  const [fov, setFov] = useState(false);
  const [paths, setPaths] = useState(false);
  const [worldLog, setWorldLog] = useState<WorldEvent[]>([]);
  const bus = useBus("admin", (m) => {
    if (m.type === "STATE_REQUEST") bus.send("STATE_SNAPSHOT", { stats: statsRef.current });
    if (m.type === "GAME_SNAPSHOT") setWorld(m.payload.snapshot);
    if (m.type === "WORLD_EVENT") { const ev = m.payload.event; setWorldLog((l) => [ev, ...l].slice(0, 12)); }
  });
  const queue = (action: "skip" | "clear" | "pause" | "resume") => bus.send("VOICE_EVENT", { action });

  function game(command: GameCommand, msg: string) {
    bus.send("GAME_COMMAND", { command });
    note(msg);
  }
  function note(t: string) {
    setSent(t);
  }
  function pushVoice(v: VoiceSettings) {
    setVoice(v);
    bus.send("VOICE_EVENT", { action: "settings", settings: v });
  }
  function pushStats(s: SurvivalStats) {
    setStats(s);
    bus.send("STATUS_UPDATE", { stats: s });
  }
  function sendEvent(type: GameEventType) {
    const withViewer = type === "viewer_help" || type === "viewer_sabotage";
    const event = { type, at: Date.now(), ...(withViewer && viewer ? { viewer } : {}) };
    if (withViewer) bus.send("SPECTATOR_EVENT", { event, react });
    else bus.send("GAME_EVENT", { event, react });
    note(`Enviado: ${EVENT_LABELS[type]}`);
  }

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl text-toxic">PAINEL DE CONTROLE</h1>
        <BusStatusBadge status={bus.status} peers={bus.peers} log={bus.log} />
        <nav className="flex gap-3 text-sm">
          <Link to="/" className="underline">Início</Link>
          <Link to="/overlay" search={{ transparent: false }} className="underline">Overlay</Link>
          <Link to="/kai-lab" className="underline">Laboratório</Link>
        </nav>
      </header>
      <p className="mb-4 text-sm text-muted-foreground">
        Os comandos vão para o overlay aberto neste mesmo navegador (por exemplo, numa aba ou no OBS como janela do navegador).
      </p>
      {sent && <p className="mb-4 text-sm text-toxic" role="status">{sent}</p>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <section className="space-y-4 border-2 border-border bg-card p-4">
          <h2 className="font-display text-sm text-toxic">VOZ DO OVERLAY</h2>
          <div className="flex items-center justify-between text-sm">
            <Label htmlFor="a-voice">Voz ligada</Label>
            <Switch id="a-voice" checked={voice.enabled} onCheckedChange={(v) => pushVoice({ ...voice, enabled: v })} />
          </div>
          <div className="space-y-2 text-sm">
            <Label>Volume: {Math.round(voice.volume * 100)}%</Label>
            <Slider min={0} max={1} step={0.05} value={[voice.volume]} onValueChange={(v) => pushVoice({ ...voice, volume: v[0] ?? voice.volume })} />
          </div>
          <div className="space-y-2 text-sm">
            <Label>Velocidade: {voice.rate.toFixed(2)}x</Label>
            <Slider min={0.6} max={1.8} step={0.05} value={[voice.rate]} onValueChange={(v) => pushVoice({ ...voice, rate: v[0] ?? voice.rate })} />
          </div>
          <div className="space-y-2 text-sm">
            <Label>Pausa entre falas: {(voice.gapMs / 1000).toFixed(1)}s</Label>
            <Slider min={0} max={5000} step={100} value={[voice.gapMs]} onValueChange={(v) => pushVoice({ ...voice, gapMs: v[0] ?? voice.gapMs })} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => { queue("skip"); note("Fala interrompida"); }}>Interromper</Button>
            <Button size="sm" variant="secondary" onClick={() => { queue("clear"); note("Fila limpa"); }}>Limpar fila</Button>
            <Button size="sm" variant="secondary" onClick={() => { queue("pause"); note("Falas pausadas"); }}>Pausar falas</Button>
            <Button size="sm" variant="secondary" onClick={() => { queue("resume"); note("Falas retomadas"); }}>Retomar</Button>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const t = line.trim().slice(0, 280);
              if (!t) return;
              bus.send("KAI_SPEECH", { text: t, emotion: "idle" });
              setLine("");
              note("Fala enviada ao overlay");
            }}
          >
            <Input aria-label="Fala manual" value={line} maxLength={280} onChange={(e) => setLine(e.target.value)} placeholder="Fazer o KAI dizer..." />
            <Button type="submit" disabled={!line.trim()}>Falar</Button>
          </form>
        </section>

        <section className="space-y-4 border-2 border-border bg-card p-4">
          <h2 className="font-display text-sm text-toxic">ACONTECIMENTOS</h2>
          <div className="flex items-center gap-2 text-sm">
            <Switch id="a-react" checked={react} onCheckedChange={setReact} />
            <Label htmlFor="a-react">KAI reage com fala (usa IA)</Label>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Label htmlFor="a-viewer">Espectador</Label>
            <Input id="a-viewer" value={viewer} maxLength={40} onChange={(e) => setViewer(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            {GAME_EVENT_TYPES.map((t) => (
              <Button key={t} size="sm" variant="outline" onClick={() => sendEvent(t)}>{EVENT_LABELS[t]}</Button>
            ))}
          </div>
        </section>

        <section className="space-y-4 border-2 border-border bg-card p-4">
          <h2 className="font-display text-sm text-toxic">INDICADORES (DEMONSTRAÇÃO)</h2>
          <p className="text-xs text-muted-foreground">Estes valores alimentam só o laboratório. Com o jogo aberto, o overlay mostra a vida, a fome e a sede reais do KAI.</p>
          {(["health", "hunger", "thirst", "survival"] as const).map((k) => (
            <div key={k} className="space-y-2 text-sm">
              <Label>{{ health: "Vida", hunger: "Fome", thirst: "Sede", survival: "Sobrevivência" }[k]}: {stats[k]}</Label>
              <Slider min={0} max={100} step={1} value={[stats[k]]} onValueChange={(v) => pushStats({ ...stats, [k]: v[0] ?? stats[k] })} />
            </div>
          ))}
        </section>

        {DEV_TOOLS && (
          <section className="space-y-3 border-2 border-border bg-card p-4 md:col-span-2 xl:col-span-3" data-testid="world-dev">
            <h2 className="font-display text-sm text-toxic">MUNDO (FERRAMENTAS DE TESTE)</h2>
            <p className="text-sm text-muted-foreground" data-testid="world-state">
              {world
                ? `${world.location} · Dia ${world.clock.day}, ${world.clock.time} (${PHASE_LABELS[world.clock.phase]}) · ${WEATHER_LABELS[world.weather]} · ${world.moving ? "andando" : "parado"} · X ${world.position.x} Y ${world.position.y} · ${world.scene.fps} FPS`
                : "Abra o overlay para receber o estado do mundo. No overlay, o KAI anda com W, A, S e D."}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => { bus.send("GAME_COMMAND", { command: { cmd: "reset" } }); note("KAI voltou ao ponto inicial"); }}>Reiniciar posição</Button>
              <Button size="sm" variant="secondary" onClick={() => { bus.send("GAME_COMMAND", { command: { cmd: "next_phase" } }); note("Avançou para a próxima parte do dia"); }}>Avançar período do dia</Button>
              {WEATHERS.map((w) => (
                <Button key={w} size="sm" variant={world?.weather === w ? "default" : "outline"} onClick={() => { bus.send("GAME_COMMAND", { command: { cmd: "weather", weather: w } }); note(`Clima: ${WEATHER_LABELS[w]}`); }}>{WEATHER_LABELS[w]}</Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-6 text-sm">
              <div className="flex items-center gap-2">
                <Switch id="w-info" checked={info} onCheckedChange={(v) => { setInfo(v); bus.send("GAME_COMMAND", { command: { cmd: "info", on: v } }); }} />
                <Label htmlFor="w-info">Coordenadas e FPS no overlay</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="w-col" checked={colliders} onCheckedChange={(v) => { setColliders(v); bus.send("GAME_COMMAND", { command: { cmd: "colliders", on: v } }); }} />
                <Label htmlFor="w-col">Mostrar colisões</Label>
              </div>
            </div>
          </section>
        )}

        {DEV_TOOLS && (
          <section className="space-y-3 border-2 border-border bg-card p-4 md:col-span-2 xl:col-span-3" data-testid="zombie-dev">
            <h2 className="font-display text-sm text-toxic">ZUMBIS (FERRAMENTAS DE TESTE)</h2>
            <p className="text-sm text-muted-foreground" data-testid="zombie-state">
              {world
                ? `${world.combat.zombies}/${MAX_ACTIVE_ZOMBIES} zumbis ativos · ${world.combat.chasing} perseguindo · integridade ${Math.round(world.combat.health)}/${world.combat.maxHealth} · ${world.scene.fps} FPS · ${world.combat.pathsComputed} rotas calculadas`
                : "Abra o overlay para controlar os zumbis. Zumbis só existem na cidade (não entram nas casas)."}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {ZOMBIE_KINDS.map((k) => (
                <Button key={k} size="sm" variant="secondary" onClick={() => game({ cmd: "spawn_zombie", kind: k }, `Gerado: ${ZOMBIE_STATS[k].label}`)}>Gerar {ZOMBIE_STATS[k].label.toLowerCase()}</Button>
              ))}
              <Button size="sm" variant="secondary" onClick={() => game({ cmd: "horde" }, "Pequena horda gerada perto do KAI")}>Gerar pequena horda</Button>
              <Button size="sm" variant="destructive" onClick={() => game({ cmd: "clear_zombies" }, "Todos os zumbis removidos")}>Limpar zumbis</Button>
              <Button size="sm" variant="outline" onClick={() => game({ cmd: "noise" }, "Barulho forte na posição do KAI")}>Fazer barulho no KAI</Button>
              <Button size="sm" variant="outline" onClick={() => game({ cmd: "kai_attack" }, "KAI empurrou")}>KAI empurrar (ou Espaço)</Button>
            </div>
            <div className="flex flex-wrap gap-6 text-sm">
              <div className="flex items-center gap-2">
                <Switch id="z-ai" checked={world?.combat.ai ?? true} onCheckedChange={(v) => game({ cmd: "zombie_ai", on: v }, v ? "Inteligência dos zumbis ligada" : "Inteligência dos zumbis desligada")} />
                <Label htmlFor="z-ai">Inteligência dos zumbis</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="z-fov" checked={fov} onCheckedChange={(v) => { setFov(v); game({ cmd: "show_fov", on: v }, v ? "Campos de visão visíveis" : "Campos de visão ocultos"); }} />
                <Label htmlFor="z-fov">Mostrar campos de visão</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="z-paths" checked={paths} onCheckedChange={(v) => { setPaths(v); game({ cmd: "show_paths", on: v }, v ? "Rotas visíveis" : "Rotas ocultas"); }} />
                <Label htmlFor="z-paths">Mostrar rotas de perseguição</Label>
              </div>
            </div>
            <div>
              <h3 className="mb-1 text-xs font-semibold text-muted-foreground">ACONTECIMENTOS DO MUNDO</h3>
              {worldLog.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum ainda.</p>
              ) : (
                <ul className="space-y-0.5 text-sm" data-testid="world-log">
                  {worldLog.map((e, i) => (
                    <li key={`${e.at}-${i}`}>
                      <span className="text-muted-foreground">{new Date(e.at).toLocaleTimeString("pt-BR")}</span> {WORLD_EVENT_LABELS[e.type]}
                      {e.zombie ? ` (${ZOMBIE_STATS[e.zombie].label.toLowerCase()})` : ""}
                      {e.count !== undefined ? ` · ${e.count}` : ""}
                      {e.damage !== undefined ? ` · -${e.damage}` : ""}
                      {e.health !== undefined ? ` · integridade ${e.health}` : ""}
                      {e.item ? ` · ${ITEM_LABELS[e.item].toLowerCase()}` : ""}
                      {e.goal ? ` · ${GOAL_LABELS[e.goal]}` : ""}
                      {` · ${e.location}`}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}

        {DEV_TOOLS && (
          <section className="space-y-3 border-2 border-border bg-card p-4 md:col-span-2 xl:col-span-3" data-testid="survival-dev">
            <h2 className="font-display text-sm text-toxic">SOBREVIVÊNCIA (FERRAMENTAS DE TESTE)</h2>
            {world ? (
              <div className="space-y-1 text-sm" data-testid="survival-state">
                <p><span className="font-semibold">{world.survival.label}</span> · objetivo {world.survival.goal} · destino {world.survival.target ?? "nenhum"}</p>
                <p className="text-muted-foreground">Motivo: {world.survival.reason}</p>
                <p>Vida {Math.round(world.combat.health)} · fome {world.survival.hunger} · sede {world.survival.thirst} · comida {world.survival.inventory.comida} · água {world.survival.inventory.agua} · kits {world.survival.inventory.kit} · {world.survival.spotsLeft} pontos de coleta com estoque</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Abra o overlay para ver o estado do KAI.</p>
            )}
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <Switch id="s-auto" checked={world?.survival.autonomy ?? false} disabled={!world} onCheckedChange={(v) => game({ cmd: "autonomy", on: v }, v ? "Autonomia ligada: o teclado fica desativado" : "Autonomia desligada: controle pelo teclado")} />
                <Label htmlFor="s-auto">Autonomia do KAI</Label>
              </div>
              <Button size="sm" variant="secondary" disabled={!world} onClick={() => game({ cmd: "restore_needs" }, "Vida, fome e sede restauradas")}>Restaurar necessidades</Button>
              <Button size="sm" variant="secondary" disabled={!world} onClick={() => game({ cmd: "add_supplies" }, "+2 comida, +2 água, +2 kits")}>Adicionar recursos</Button>
            </div>
            <p className="text-xs text-muted-foreground">Com a autonomia desligada: W A S D para andar, 1 come, 2 bebe, 3 usa kit médico. Pontos de coleta vazios reabastecem na virada do dia do jogo.</p>
          </section>
        )}

        <section className="border-2 border-dashed border-border p-4 md:col-span-2 xl:col-span-3">
          <h2 className="mb-2 font-display text-sm text-muted-foreground">PRÓXIMAS FASES</h2>
          <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
            {NEXT.map((n) => <li key={n}>• {n}</li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}
