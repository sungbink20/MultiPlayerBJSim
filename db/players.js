import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, 'players.json');

let players = new Map();
let nextId = 1;

function load() {
  try {
    const data = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(data);
    players = new Map(parsed.players.map(p => [p.id, p]));
    nextId = parsed.nextId ?? Math.max(0, ...players.keys()) + 1;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    players = new Map();
    nextId = 1;
  }
}

function save() {
  const data = {
    players: [...players.values()],
    nextId,
  };
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

load();

export function createPlayer(name, initialStack = 1000) {
  const id = String(nextId++);
  const player = {
    id,
    name: name || 'Player',
    stack: initialStack,
    totalProfitLoss: 0,
  };
  players.set(id, player);
  save();
  return player;
}

export function getPlayer(id) {
  return players.get(id) ?? null;
}

export function getPlayerStack(id) {
  const p = players.get(id);
  return p ? p.stack : null;
}

export function debitPlayer(id, amount) {
  const p = players.get(id);
  if (!p) return false;
  p.stack -= amount;
  p.totalProfitLoss -= amount;
  save();
  return true;
}

export function creditPlayer(id, amount) {
  const p = players.get(id);
  if (!p) return false;
  p.stack += amount;
  p.totalProfitLoss += amount;
  save();
  return true;
}

export function getAllPlayers() {
  return [...players.values()];
}
