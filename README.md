# Terrafactorem

A generative map maker that is becoming a **living campaign world** for tabletop game masters:
a fantasy world with a real history that keeps changing between game sessions.

**Status:** you can generate a map, fill it with cultures and states, edit them, and save the
result. The living history features are planned, not built.

## What works today

- Realistic terrain: moving plates raise mountains, rivers wear them down, and wind, latitude,
  and mountains decide where it rains
- Seeded, so the same seed and settings always give the same map
- Three land shapes: continent, archipelago, and pangaea
- Ocean currents that warm some coasts and turn others to desert
- Rivers, deltas, lakes, and 14 land biomes based on the real Köppen climate system
- Settings for map size (1,000 to 6,000 km), land area, plates, erosion, latitude, temperature, and rainfall
- A random seed button
- Generated cultures and states with their own names, borders, and capitals
- Editing for all of them: paint borders, rename, recolor, move capitals, add, delete, and undo
- A login page first, where you can sign in, create an account, or continue as a guest
- Named worlds, saved to your account or, for guests, only in your browser, with export and import
  as a file
- A 2D view with pan and zoom (the 3D button is only a placeholder)
- Four skins, chosen in Settings, that change the layout and how the map is drawn: Open relief
  (the default), Survey sheet, One-ink module, and Gazetteer

## What's planned

- **Living history:** simulate centuries of wars, migrations, and fallen cities, and scrub
  through them on a timeline
- **Reasons for everything:** click any border, city, or ruin to see the events behind it
- **Editable past:** change an event and see the consequences spread, without losing your
  other changes
- **Factions:** groups with goals, resources, allies, and rivals suggest moves between
  sessions; the game master accepts, edits, or rejects them
- **Player news:** players see only the rumors and news they'd plausibly hear
- **Session recaps:** a possible later feature that turns a recorded session into proposed
  timeline events

## Roadmap

Proposed order; each step should be useful before the next one starts.

1. **Validate:** talk to game masters and try the closest existing tools
2. **Foundation (done):** save and load worlds
3. **Faction tracker:** factions, suggested moves, approvals, and an event log
4. **Places on the map:** cultures, states, and borders, and rivers (done); settlements
5. **Timeline:** scrub borders and settlements through time
6. **History simulation:** generate the past, explain it, and handle edits to it
7. **Sharing:** read-only links and player views

## Run it locally

```bash
npm install      # also installs the app in src/
npm run dev      # then open http://localhost:5173
```

## Pricing ideas

Guesses to test, not decisions.

- **Free:** one world, about 100 years of history, up to three factions, and a shareable
  read-only link. Players always join free.
- **Paid:** full history, unlimited worlds and factions, between-session updates, and private
  player views. Starting point: $20-30 one time before trying a subscription.

See `CLAUDE.md` for project context, research, and open questions.
