# Multihand Blackjack Simulator
<img width="1206" height="584" alt="Screenshot 2026-03-05 at 3 18 21 PM" src="https://github.com/user-attachments/assets/08dbb764-9a97-4112-adb3-a6ac4d67745e" />

A web-based blackjack table with **7 seats**. Join as a player, choose your buy-in, place bets, and play. The backend stores each player’s name, stack, and net profit/loss. Turn order runs from seat 1 through seat 7 (then dealer).

## Features

- **7 player positions** — Each seat is one unique player; one player can only occupy one seat.
- **Join as a new player** — Enter your name and pick a starting stack (presets or custom amount).
- **Per-seat stats** — Each seat shows that player’s current stack and net P/L.
- **Standard blackjack** — Hit, Stand, Double down, Split. Dealer stands on 17, hits soft 17. Blackjack pays 3:2.
- **Persistent players** — Names, stacks, and total profit/loss are saved in `db/players.json`.

## Run

**Development (backend + frontend with hot reload):**

```bash
# Terminal 1: start backend
npm run server

# Terminal 2: start frontend (proxies /api to backend)
cd client && npm run dev
```

Open **http://localhost:5173**. The API runs on **http://localhost:3001**.

**Production (single server):**

```bash
cd client && npm run build
cd .. && npm run server
```

Open **http://localhost:3001**.

## How to play

1. Click **Join** on an empty seat. Enter your name and starting stack, then confirm.
2. Place a bet (only your seat shows the bet input).
3. Click **Deal** when at least one bet is placed. Turn order is seat 1 → seat 7.
4. When it’s your turn, use **Hit**, **Stand**, **Double**, or **Split** (only your hand shows actions).
5. After the round, click **New Round**. Payouts are applied and stacks/P/L are updated.

## Tech

- **Backend:** Node (ESM), Express. In-memory game state; players persisted in `db/players.json`.
- **Frontend:** React (Vite), fetch to `/api`.

## License

MIT
