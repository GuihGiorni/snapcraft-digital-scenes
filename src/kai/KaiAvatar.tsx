import type { KaiEmotion } from "./types";

interface Props {
  emotion: KaiEmotion;
  speaking: boolean;
  /** 0 = closed, 1 = fully open. Driven by the voice system. */
  mouth: number;
  size?: number;
}

const COLOR: Record<KaiEmotion, string> = {
  idle: "var(--toxic)",
  talking: "var(--toxic)",
  happy: "var(--toxic)",
  frustrated: "var(--alert)",
  scared: "var(--water)",
  celebrating: "var(--alert)",
};

function Eyes({ emotion, c }: { emotion: KaiEmotion; c: string }) {
  switch (emotion) {
    case "happy":
      return (
        <g stroke={c} strokeWidth="7" fill="none" strokeLinecap="square">
          <path d="M58 92 L70 80 L82 92" />
          <path d="M118 92 L130 80 L142 92" />
        </g>
      );
    case "frustrated":
      return (
        <g fill={c}>
          <rect x="56" y="86" width="28" height="8" />
          <rect x="116" y="86" width="28" height="8" />
          <path d="M52 70 L88 80 L88 74 L54 64 Z" />
          <path d="M148 70 L112 80 L112 74 L146 64 Z" />
        </g>
      );
    case "scared":
      return (
        <g>
          <circle cx="70" cy="86" r="15" fill="none" stroke={c} strokeWidth="5" />
          <circle cx="130" cy="86" r="15" fill="none" stroke={c} strokeWidth="5" />
          <rect x="67" y="83" width="6" height="6" fill={c} />
          <rect x="127" y="83" width="6" height="6" fill={c} />
        </g>
      );
    case "celebrating":
      return (
        <g fill={c}>
          <path d="M70 70 L74 82 L86 86 L74 90 L70 102 L66 90 L54 86 L66 82 Z" />
          <path d="M130 70 L134 82 L146 86 L134 90 L130 102 L126 90 L114 86 L126 82 Z" />
        </g>
      );
    default:
      return (
        <g fill={c} className="anim-blink">
          <rect x="58" y="74" width="24" height="24" />
          <rect x="118" y="74" width="24" height="24" />
        </g>
      );
  }
}

function Mouth({ emotion, speaking, mouth, c }: { emotion: KaiEmotion; speaking: boolean; mouth: number; c: string }) {
  if (speaking) {
    const h = 4 + Math.round(mouth * 22);
    return <rect x="78" y={128 - h / 2} width="44" height={h} fill={c} />;
  }
  if (emotion === "happy" || emotion === "celebrating") return <path d="M74 122 L84 134 L116 134 L126 122" stroke={c} strokeWidth="6" fill="none" />;
  if (emotion === "frustrated") return <path d="M78 134 L92 126 L108 134 L122 126" stroke={c} strokeWidth="6" fill="none" />;
  if (emotion === "scared") return <rect x="88" y="120" width="24" height="18" fill="none" stroke={c} strokeWidth="5" />;
  return <rect x="80" y="126" width="40" height="5" fill={c} />;
}

export function KaiAvatar({ emotion, speaking, mouth, size = 220 }: Props) {
  const shown: KaiEmotion = speaking && emotion === "idle" ? "talking" : emotion;
  const c = COLOR[shown];
  const motion =
    shown === "scared" ? "anim-shake" : shown === "celebrating" ? "anim-jump" : "anim-bob";
  return (
    <div className={motion} style={{ width: size, height: size }} data-testid="kai-avatar" data-emotion={shown}>
      <svg viewBox="0 0 200 200" width={size} height={size} role="img" aria-label={`KAI-0 ${shown}`} shapeRendering="crispEdges">
        {/* antenna */}
        <rect x="96" y="8" width="8" height="26" fill="var(--muted-foreground)" />
        <rect x="90" y="2" width="20" height="12" fill={speaking ? c : "var(--danger)"} />
        {/* head */}
        <rect x="22" y="34" width="156" height="130" fill="var(--card)" stroke={c} strokeWidth="6" />
        <rect x="14" y="78" width="10" height="40" fill="var(--muted-foreground)" />
        <rect x="176" y="78" width="10" height="40" fill="var(--muted-foreground)" />
        {/* visor */}
        <rect x="38" y="52" width="124" height="96" fill="var(--background)" />
        <rect x="38" y="52" width="124" height="96" className="scanlines" opacity="0.5" fill="transparent" />
        <Eyes emotion={shown} c={c} />
        <Mouth emotion={shown} speaking={speaking} mouth={mouth} c={c} />
        {/* scratches / label */}
        <rect x="140" y="152" width="30" height="6" fill={c} opacity="0.7" />
        <text x="30" y="160" fontSize="10" fill="var(--muted-foreground)" fontFamily="monospace">KAI-0</text>
        {/* neck */}
        <rect x="76" y="164" width="48" height="14" fill="var(--muted-foreground)" />
        <rect x="56" y="178" width="88" height="18" fill="var(--card)" stroke={c} strokeWidth="4" />
      </svg>
    </div>
  );
}
