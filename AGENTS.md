<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Dead Days architecture
- `src/kai/` (persona, brain client, avatar) never imports `src/game/`, and vice versa; they communicate only through `src/events/`. Why: the conversational model must stay separate from the game engine.
- Viewer/chat text is passed to the model only as quoted data inside `buildInput`, never in `buildInstructions`. Why: viewers must not alter KAI's internal instructions.
- AI calls go through `src/lib/kai.functions.ts` → `kai.server.ts` with zod limits; the browser enforces a minimum interval between requests. Why: keys stay server-side and cost stays bounded.
- Voice engines implement `VoiceProvider`; UI uses `useVoice`/`SpeechQueue` only. Why: swap to an external TTS vendor without touching the rest.
- All cross-screen messages go through the single `getHub()` BroadcastChannel in `src/events/bus.ts` (typed, zod-validated envelopes; never closed per component); screens use `useBus(role)`. Why: a per-component channel closed on remount silently dropped messages.
- When an overlay is online it plays KAI's voice; the lab only speaks locally when none is open (voice test excepted). Why: avoid double audio.
- Game world art (tiles, KAI sprite, fog, light) is drawn in code by `src/game/world/tileset.ts`; maps are pure data in `maps.ts` with tests. Why: original art, no asset downloads, testable layout.
- The game publishes `GameSnapshot` via `GameBridge`; the overlay relays it as `GAME_SNAPSHOT` and forwards `GAME_COMMAND`. Dev controls are gated by `DEV_TOOLS` in `src/game/devtools.ts`. Why: one event path, easy to disable debug.
- Game renders at 1/4 internal resolution (`PIXEL_SCALE`), capped with `fps.limit: 30` on requestAnimationFrame (never `forceSetTimeOut`). Off-camera zombies keep AI and movement but skip animation and depth work. Why: setTimeout pacing settled near 27 FPS; crisp pixels on the Ryzen 5 7520U target.
- Phaser loads only via dynamic import inside `PhaserHost`'s effect. Why: SSR cannot evaluate Phaser.
- Overlay is a fixed 1080x1920 stage scaled to the window. Why: OBS Browser Source compatibility.
- Zombie AI is rule-based (`src/game/zombies/brain.ts` pure state machine), never an LLM; perception, noise and A* live in pure modules with tests. Why: deterministic, cheap, testable.
- `ZombieManager` caps active zombies (`MAX_ACTIVE_ZOMBIES`), staggers thinking (5 Hz near, ~1 Hz far) and limits A* to a per-frame budget with `PathCache`. Why: hold ~30 FPS on the target PC.
- Game happenings leave the scene only as `WorldEvent` via `GameBridge.emit` → overlay → bus `WORLD_EVENT`; damage events are batched. Why: one structured path for the future conversational brain.
- Trees, pines and lamps are drawn as Y-sorted sprites (`depthAt`), their tiles stay invisible for collision. Why: characters can walk behind them.
- KAI survival is rule-based in `src/game/survivor/` (pure `needs`, `resources`, `decide` priorities + hysteresis; `Autopilot` turns decisions into A* movement with stuck/ban handling). When autonomy is on the keyboard is ignored. Why: deterministic, testable, no LLM per move, no input fight.
- Resource spots live in scene state (survive map changes) and restock when a later game day begins. Why: explicit, limited loot.
