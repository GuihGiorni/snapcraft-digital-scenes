import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { VoiceSettings } from "./useVoice";

interface Props {
  settings: VoiceSettings;
  onChange: (s: VoiceSettings) => void;
  ptVoices: SpeechSynthesisVoice[];
  supported: boolean;
}

export function VoicePanel({ settings, onChange, ptVoices, supported }: Props) {
  return (
    <div className="space-y-4 text-sm">
      {!supported && <p className="border border-alert p-2 text-alert">Este navegador não oferece voz. O KAI vai falar só pelo balão.</p>}
      {supported && ptVoices.length === 0 && <p className="text-muted-foreground">Nenhuma voz em português encontrada; será usada a voz padrão.</p>}
      <div className="flex items-center justify-between">
        <Label htmlFor="voice-on">Voz ligada</Label>
        <Switch id="voice-on" checked={settings.enabled} onCheckedChange={(v) => onChange({ ...settings, enabled: v })} />
      </div>
      {ptVoices.length > 0 && (
        <div className="space-y-1">
          <Label htmlFor="voice-pick">Voz</Label>
          <select
            id="voice-pick"
            className="w-full border border-input bg-background p-2"
            value={settings.voiceName ?? ""}
            onChange={(e) => onChange({ ...settings, voiceName: e.target.value || null })}
          >
            <option value="">Automática (pt-BR)</option>
            {ptVoices.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="space-y-2">
        <Label>Volume: {Math.round(settings.volume * 100)}%</Label>
        <Slider min={0} max={1} step={0.05} value={[settings.volume]} onValueChange={(v) => onChange({ ...settings, volume: v[0] ?? settings.volume })} />
      </div>
      <div className="space-y-2">
        <Label>Velocidade: {settings.rate.toFixed(2)}x</Label>
        <Slider min={0.6} max={1.8} step={0.05} value={[settings.rate]} onValueChange={(v) => onChange({ ...settings, rate: v[0] ?? settings.rate })} />
      </div>
      <div className="space-y-2">
        <Label>Pausa entre falas: {(settings.gapMs / 1000).toFixed(1)}s</Label>
        <Slider min={0} max={5000} step={100} value={[settings.gapMs]} onValueChange={(v) => onChange({ ...settings, gapMs: v[0] ?? settings.gapMs })} />
      </div>
    </div>
  );
}
