# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Repo Is

Terrafactorem is a generative map maker: a React/Vite client served by a small Express server.
It is being turned into a **living campaign world** for tabletop game masters: a fantasy world
whose history can be simulated, explored, and edited, and which keeps changing between sessions.

**Status (2026-12-29):** the map generator works, and worlds can be saved in the browser and
exported/imported as JSON. Cultures and states can be generated and edited (borders, names,
colors, capitals, add/delete, undo). There is no timeline, and nothing in the UI creates later
events, moves, or rumors yet. Accounts are optional: signed-in users save
worlds to the server instead of the browser. It deploys to k3s; see Hosting.

It's a passion and portfolio project first, with possible income second. `README.md` has the
feature list, roadmap, and pricing ideas. Update this file as decisions are made.

## Commands

Run from the repo root:

```bash
npm install       # installs root packages, then src/ through postinstall
npm run dev       # Express on :3000 and Vite on :5173; use :5173
npm run build     # builds the client and server into src/dist
npm start         # serves the build on :3000
```

Check changes (there is no linter yet):

```bash
npm run typecheck  # client and server
npm test           # engine, world, and server, using Node's test runner through tsx
```

## Architecture Today

- `src/index.ts`: starts the Express server. `GET /health` returns 200, `/api` is accounts and
  saved worlds, and everything else serves the client
- `src/server/`: accounts and saved worlds, on Postgres. With no database, accounts are off and
  the rest still works. `npm run dev` uses a local database in `src/.dev-data`
  - `app.ts`: routes and security headers; `db.ts`: connection and tables, created at startup
  - `accounts.ts`, `sessions.ts`, `passwords.ts`, `limits.ts`: sign-in, cookies, hashing, rate limits
  - `worlds.ts`: saved worlds; refuses a save that would overwrite another device's. Limits protect
    bulbasaur: 1 MB a world, 20 MB an account, 2 GB for the site, and few transfers at once
  - `email.ts`: password reset emails through Resend
- `src/client/src/account/`, `hooks/useAccountStore.ts`, `components/account/`: the client side of
  accounts
- `src/client/src/engine/`: map generation in plain TypeScript, with no React
  - `generateMap.ts`: the entry point, running the steps below in order; `mapWorker.ts` runs it in
    a web worker because it takes about 4 seconds
  - `tectonics.ts`: plates, continental crust, uplift where plates meet, and sea level
  - `refine.ts`: enlarges the half-size map used for plates and early erosion, adding detail
  - `erosion.ts`, `drainage.ts`: rivers cut the rising land (stream power law); water routing
  - `ocean.ts`: wind-driven currents (Stommel's model) and upwelling, and the heat they move
  - `climate.ts`, `wind.ts`, `carry.ts`: temperature and seasonal rain from latitude, height, wind, and mountains
  - `biomes.ts`: biomes from climate, following Köppen; `rivers.ts`, `deltas.ts`: river flow,
    lakes, and deltas
  - `noise.ts`, `grid.ts`, `heap.ts`, `scale.ts`: helpers. `sizeKm` sets the real size; give
    distances in km, not cells, so results don't depend on resolution
  - `regions.ts`: splits land into small numbered regions, the unit of territory, with land and
    sea links between them
  - `peoples.ts`, `names.ts`: place cultures and states on regions; names, colors
  - `types.ts`: `GenerationParams`, `MapData`, `RegionMap`, and the defaults (1024x1024)
- `src/client/src/world/`: the saved world, in plain TypeScript with no React
  - `types.ts`: `World`, `WorldEvent`, `Effect`, `Move`, `Rumor`, and the derived `WorldState`
  - `replay.ts`: `replayEvents()` works out cultures, factions, and territory at a date,
    and reports conflicts
  - `setup.ts`: the starting world, held in one `source: "setup"` event that edits rewrite
  - `parseWorld.ts`: validates imported and stored worlds; update it with every type change
  - `storage.ts`: IndexedDB
- `src/client/src/hooks/useWorldStore.ts`: the open world, unsaved changes, save/open/import, edits, undo
- `src/client/src/hooks/useEditorStore.ts`: map layer, tool, and selection; never saved
- `src/client/src/hooks/useMapStore.ts`: Zustand store for settings, map data, and view mode
- `src/client/src/hooks/useMapGeneration.ts`: regenerates 300 ms after a setting changes
- `src/client/src/skins.ts`, `hooks/useSettingsStore.ts`: the skins, and the chosen one (kept in
  localStorage, not in the account). Open relief is the default
- `src/client/src/components/layouts/`: one layout per skin, each arranging the same shared
  controls. Put new controls in shared components, then place them in all four layouts
- `src/client/src/styles/`: `base.css` for shared structure, plus one file per skin, scoped by
  `[data-skin]`. Fonts come from Google Fonts, linked in `index.html`
- `src/client/src/components/map2d/`: `Canvas2DView.tsx` handles pan, zoom, and painting;
  `mapStyles.ts` holds how each skin draws the map; `renderMap.ts` draws any style, as an
  overview and as a smooth close-up once the view stops moving; `fields.ts` has distance helpers
- `src/client/src/components/peoples/`: generates, lists, and edits cultures and states
- `src/client/src/components/controls/`, `world/`, `settings/`, `layout/`: terrain settings, world
  name and files, the settings dialog, and small shared pieces
- `src/client/alea.ts`: the seeded random number generator

The map is a pixel grid: `MapData` holds elevation in meters and biome per cell, plus
rivers and regions. There are no settlements (only capitals), and terrain can't be painted. The 3D view is a placeholder;
`three` and the react-three packages are installed but unused.

Keep `engine/` free of React, and use seeded randomness (`alea`) there, never `Math.random()`.

## Direction

### Decided

- **Build the living campaign world by modifying this app**, not in a separate project
- **The living history is the product, not map making.** Azgaar's free, MIT-licensed generator
  is far ahead, so don't try to match its map features.
- **The faction tracker is part of this.** It drives the "advance the world" feature.
- **Consider a free tier** alongside any paid pricing
- **An ordered event log is the source of truth.** Factions are never stored; they're derived by
  replaying events. Each event records its causes, which is what answers "why is this here?"
- **The login page comes first, and accounts are optional.** Signed-in users save worlds to their
  account. Guests never save to the server, only in the browser (IndexedDB). The page is skipped
  when the server has no accounts; see `needsLogin()` in `useAccountStore.ts`. JSON export/import works for both.

- **Use this app's own terrain as the base**, adding only what history needs. Importing Azgaar
  maps could come later as an option.
- **Make terrain as realistic as possible**, by simulating causes instead of shaping noise. Not
  modeled: plates changing direction (old ranges are approximated with noise, and it would add
  little), sediment beyond deltas and filled hollows, salt lakes.
- **Four skins, with Open relief as the default.** A skin changes the layout and the map style,
  never the world
- **Cultures and states are generated, and everything about them is editable.** A state is a
  faction with `kind: "state"`; other factions are `"group"`.

### Proposed, Not Decided

Confirm with the user before treating these as settled.

- **Build the faction tracker next.** It shows whether game masters want between-session updates before the simulation gets built.
- **Run the simulation in the browser**, so free users cost little to serve
- **Use ordinary procedural generation, with no AI-generated art.** Inkarnate banned AI art
  from its marketplace after community complaints. Using AI for text, such as rumors, is open.
- **Repeatable results:** the same seed and edits always produce the same world
- **Game master edits are pinned:** re-running history works around them and never silently
  overwrites them; conflicts are shown

### Core Concepts

| Term | Meaning |
|---|---|
| World | One campaign setting: a map, factions, and a timeline |
| Faction | A group with goals, resources, territory, allies, and rivals |
| Move | Something a faction wants to do next; suggested, then accepted, edited, or rejected |
| Event | Something that happened, with a date, causes, and effects |
| Timeline | The ordered events, simulated and game-master-made |
| Rumor | What players hear about an event; may be partial or wrong |

The game master always has the final say. Suggested moves never become events without approval,
and players must never see hidden events.

### Hard Problems

- **Seed changes:** changing a map setting regenerates everything, which would break a world
  that already has history. So terrain locks while a world has any events. Worlds save
  terrain settings, not the grid, and refer to regions by number, so changing the engine's
  terrain or region output breaks saved worlds; see
  `WORLD_FORMAT_VERSION`.
- **Edits that ripple:** changing the past must update what follows without erasing the user's
  other changes
- **Interesting history:** it has to read as stories with causes, not a list of random events
- **Looks:** people share beautiful maps; ours has four map styles, but no way to export a picture
- **Reuse:** people may use it once and leave. Between-session updates are the answer to test.
- **Low prices:** at $25/yr, 1,000 subscribers is $25,000/yr before costs

### Open Questions

- Do game masters want simulated history, between-session changes, or both?
- How do they track world changes today?
- How much should the simulation decide, and how much should the game master?
- Should worlds be shareable, with player views? Accounts and the server make that possible.
- Keep the Terrafactorem name?

### Next Steps

1. Try Gleba and Cartogenesis
2. Ask about five game masters how they handle world changes between sessions
3. Prototype the faction tracker on the generated states

## Research

From search summaries on 2026-12-29, not verified first-hand. Check before relying on it.

| Product | Notes |
|---|---|
| [Azgaar](https://github.com/Azgaar/Fantasy-Map-Generator) | Free, MIT; terrain, rivers, cultures, states, editing |
| [Gleba](https://calandiel.itch.io/gleba) | World simulator in development; looks closest to this idea |
| [Cartogenesis](https://cartogenesis.com/) | Map generator that adds realms and peoples |
| [World Orogen](https://orogen.studio/generate) | Tectonics, climate, and rivers in the browser |
| [World Anvil](https://kindlepreneur.com/world-anvil/) | Worldbuilding notes and lore, about $3-25/mo |
| LegendKeeper | Worldbuilding notes and lore |
| [Inkarnate](https://inkarnate.com/faq) | Hand-made maps, listed from $25/yr |
| Wonderdraft | Hand-made maps, one-time purchase |

Not confirmed: whether anyone already offers an editable, ongoing world history for game
masters. No research has been done on faction tracker or session recap competitors.

The original idea note is `../brainstorming/living-campaign-world.md`. Session recaps, a possible
later feature, need every player's consent to record; see `../brainstorming/stream-clip-finder.md`.

## Hosting

Runs on the k3s cluster described in `../CLAUDE.md`, at `https://terrafactorem.cwnel.com`
(namespace `terrafactorem`). Manifests are in `k8s/base` and `k8s/overlays/prod`. Every push to
`main` runs `.github/workflows/deploy.yml`: test, push the image to GHCR, then apply. The last step
needs the `KUBECONFIG` and `TS_AUTHKEY` repo secrets.

Maps and history must keep running in the browser, never in the server: that's what keeps the load
on bulbasaur small. The pod is capped at 512 MB of memory and one CPU core.

Two features stay off, without failing the deploy, until they're set up:

- **Accounts** need a database in `platform-pg` and a `db-creds` Secret in the `terrafactorem`
  namespace, with keys `host`, `port`, `database`, `username`, and `password`. CI doesn't create it.
- **Password reset emails** need the `RESEND_API_KEY` and `EMAIL_FROM` repo secrets. The workflow
  copies them into the `app-secrets` Secret.

After adding either by hand, restart the deployment; it reads them only at startup.

**Known gap:** the proxies don't pass on visitors' real addresses, so the sign-up and sign-in
limits in `accounts.ts` are shared by the whole site, and one visitor can use them up. The fix
belongs in the cluster's Traefik setup. The app already reads the address Traefik reports; check
`trust proxy` in `app.ts` if there is another proxy in front of it.

The container listens on `PORT` (default 3000) and returns 200 from `GET /health`.

The old AWS setup is gone, so these are dead leftovers; don't run or extend them:
`index.ts` (root), `Pulumi.yaml`, `Pulumi.dev.yaml`, `.github/workflows/deploy.yml.txt`, and the
root `preview`, `up`, and `destroy` scripts.
