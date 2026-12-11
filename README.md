# Last Card

A multiplayer card game for you and your friends: make a room, share the 4-letter code, play.
Standard rules (108-card deck, Wild Draw Four challenges, last-card penalty, scoring to 500).

No friends around? Pick **Play against the computer** on the home screen, or have the host press
**Add a computer player** in the lobby. Computer players are run by the room server, follow the same
rules, sometimes catch you when you forget to call your last card, and pause while nobody is connected.

```
apps/web            The game you open in a browser (React + Motion). Hosted on Vercel.
apps/server         The room server: one Durable Object per room. Hosted on Cloudflare.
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

### 1. Game server on Cloudflare

Create a free account at https://dash.cloudflare.com/sign-up, then:

```bash
cd apps/server
```

```bash
npx wrangler login
```

```bash
npx wrangler deploy
```

It prints an address like `last-card-server.<your-name>.workers.dev`. Copy it.

### 2. Website on Vercel

1. Push this folder to a GitHub repository.
2. At https://vercel.com/new, import the repository.
3. Set **Root Directory** to `apps/web`. Vercel detects Vite on its own.
4. Under **Environment Variables**, add `VITE_SERVER_HOST` with the address from step 1
   (for example `last-card-server.yourname.workers.dev`).
5. Deploy. Share the `*.vercel.app` link with your friends.

Without GitHub you can deploy from your computer instead:

```bash
cd apps/web && npx vercel --prod -e VITE_SERVER_HOST=last-card-server.yourname.workers.dev
```

## How it stays smooth and correct

- The server is the only judge of the rules. Every move is checked by `game-core`, and each player
  is sent only their own hand.
- Every card on screen is one object keyed by its id. Its position comes from the game state, so it
  springs from the deck to a hand to the discard pile, and a missed update just glides into place.
- Your own plays move instantly. If the server refuses a move, the card springs back.
- Refreshing or losing connection reconnects you to the same seat.
- Rooms that nobody touches for 24 hours are cleared automatically.
