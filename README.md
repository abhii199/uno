# Last Card

A multiplayer card game for you and your friends: make a room, share the 4-letter code, play.
Standard rules (108-card deck, Wild Draw Four challenges, last-card penalty, scoring to 500).

No friends around? Pick **Play against the computer** on the home screen, or have the host press
**Add a computer player** in the lobby. Computer players are run by the room server, follow the same
rules, sometimes catch you when you forget to call your last card, and pause while nobody is connected.

```
apps/web            The game you open in a browser (React + Motion). Hosted on Vercel.
apps/server         The room server: one Durable Object per room. Hosted on Cloudflare
                    (config: wrangler.jsonc at the repository root).
packages/game-core  The rules engine, shared by both. All the rule tests live here.
scripts/bots.mjs    Fake remote players, for testing several people in one room.
```

Both hosts are free and need no credit card. A group of friends uses a tiny fraction of the free limits.

## Run it on your computer

```bash
pnpm install
```

```bash
pnpm dev
```

Open http://localhost:5173. The game server runs at http://localhost:8787.
Friends on the same Wi-Fi can join at `http://<your-computer's-IP>:5173`.

To test what several real people joining looks like, connect fake players from the command line
(replace `ABCD` with your room code):

```bash
node scripts/bots.mjs ABCD 3
```

Run the rules tests:

```bash
pnpm test
```

## Put it online (free)

It's already live:

- **Game server:** `last-card-server.abhishek-2226cse1170.workers.dev` on Cloudflare. Cloudflare redeploys it
  from GitHub on every push to `main`; the config is `wrangler.jsonc` at the repository root.
- **Website:** Vercel, project Root Directory `apps/web`. It redeploys on every push to `main` and connects
  to the server above by default. Set `VITE_SERVER_HOST` only to point it at a different server.

To deploy the server from your own computer instead:

```bash
pnpm --filter @last-card/server run deploy
```

## How it stays smooth and correct

- The server is the only judge of the rules. Every move is checked by `game-core`, and each player
  is sent only their own hand.
- Every card on screen is one object keyed by its id. Its position comes from the game state, so it
  springs from the deck to a hand to the discard pile, and a missed update just glides into place.
- Your own plays move instantly. If the server refuses a move, the card springs back.
- Refreshing or losing connection reconnects you to the same seat.
- Rooms that nobody touches for 24 hours are cleared automatically.
