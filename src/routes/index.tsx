import { createFileRoute, Link } from "@tanstack/react-router";
import { KaiAvatar } from "@/kai/KaiAvatar";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dead Days — KAI-0 contra o apocalipse" },
      { name: "description", content: "Dead Days: uma IA chamada KAI-0 tenta sobreviver ao apocalipse zumbi ao vivo." },
      { property: "og:title", content: "Dead Days — KAI-0 contra o apocalipse" },
      { property: "og:description", content: "Uma IA competitiva e sarcástica tentando sobreviver ao vivo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  const links = [
    { to: "/overlay" as const, search: { transparent: false, live: true }, title: "Iniciar live", desc: "Abra o jogo com o KAI no piloto automático e narração local." },
    { to: "/kai-lab" as const, title: "Laboratório do KAI", desc: "Converse, simule acontecimentos e teste a voz." },
    { to: "/admin" as const, title: "Painel de controle", desc: "Controle a voz e envie eventos ao overlay." },
  ];
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 bg-background p-6 text-foreground">
      <KaiAvatar emotion="idle" speaking={false} mouth={0} size={200} />
      <div className="text-center">
        <h1 className="font-display text-5xl text-toxic md:text-7xl">DEAD DAYS</h1>
        <p className="mt-3 text-muted-foreground">KAI-0 vs. o apocalipse. Fase 1: fundação.</p>
      </div>
      <div className="grid w-full max-w-3xl gap-4 md:grid-cols-2">
        <Link to="/overlay" search={{ transparent: false }} className="border-2 border-border bg-card p-4 hover:border-toxic">
          <h2 className="font-display text-sm text-toxic">Overlay 9:16</h2>
          <p className="mt-1 text-sm text-muted-foreground">Tela para o OBS. Use ?transparent=true para fundo transparente.</p>
        </Link>
        {links.map((l) => (
          <Link key={l.to} to={l.to} search={l.search} className="border-2 border-border bg-card p-4 hover:border-toxic">
            <h2 className="font-display text-sm text-toxic">{l.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{l.desc}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
