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

## Project rules

- The game renders with plain three.js (no React Three Fiber) inside `src/game/Game.tsx`, on a `ssr: false` route. Why: the user asked for a Three.js game with its own requestAnimationFrame loop.
- All rules (lanes, jump, slide, obstacles, coins, monster, score) live in `src/game/sim.ts`, which imports neither React nor three.js; `view.ts` only draws its state and `audio.ts` only reacts to its events. Why: rules stay unit-testable (`src/test/runner-sim.test.ts`).
- Feel values are named constants: `TUNING` in `sim.ts`, `CAM` in `view.ts`. Change those, not the logic, for feel feedback.
- Per-frame values go to refs / DOM text, never React state. Why: a state setter in the loop re-renders 60 times a second.
- Dev-only `window.__game` exposes `state`, `sim`, `mode()`, `simulate(seconds)`, `frames(n)` and `audioLevel()`. Use it for scripted checks: the sandbox browser renders too slowly to play in real time.
- The runner and monster are procedural meshes in `src/game/actors.ts`. Why: no CC0 human model was available; replace them if the user supplies models.
- Recorded sounds in `public/audio/` are CC0 (see CREDITS.md there); music, growl, magic and slide sounds are synthesized in `audio.ts`.
