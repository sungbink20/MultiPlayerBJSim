import { Router } from 'express';
import * as table from '../game/table.js';
import * as players from '../db/players.js';

const router = Router();
let gameTable = null;

function getTable() {
  if (!gameTable) gameTable = table.createTable();
  return gameTable;
}

function getPlayerStack(id) {
  return players.getPlayerStack(id);
}

function debitPlayer(id, amount) {
  return players.debitPlayer(id, amount);
}

function creditPlayer(id, amount) {
  return players.creditPlayer(id, amount);
}

router.get('/state', (req, res) => {
  const t = getTable();
  const state = table.getPublicState(t);
  state.positions = state.positions.map((pos) => {
    if (pos.playerId == null) return pos;
    const pl = players.getPlayer(pos.playerId);
    return pl
      ? { ...pos, playerStack: pl.stack, totalProfitLoss: pl.totalProfitLoss }
      : pos;
  });
  res.json(state);
});

router.post('/players', (req, res) => {
  const { name, initialStack = 1000 } = req.body || {};
  const stack = Number(initialStack);
  const initialStackValid = Number.isFinite(stack) && stack >= 1 && stack <= 1000000;
  const player = players.createPlayer(name, initialStackValid ? stack : 1000);
  res.status(201).json(player);
});

router.get('/players/:id', (req, res) => {
  const player = players.getPlayer(req.params.id);
  if (!player) return res.status(404).json({ error: 'Player not found' });
  res.json(player);
});

router.post('/join', (req, res) => {
  const { position, playerId, playerName } = req.body || {};
  if (position == null || position < 0 || position > 6) {
    return res.status(400).json({ error: 'Invalid position' });
  }
  const player = players.getPlayer(playerId);
  if (!player) return res.status(404).json({ error: 'Player not found' });
  const result = table.joinPosition(getTable(), position, playerId, player.name || playerName);
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json(table.getPublicState(getTable()));
});

router.post('/leave', (req, res) => {
  const { position } = req.body || {};
  if (position == null || position < 0 || position > 6) {
    return res.status(400).json({ error: 'Invalid position' });
  }
  const result = table.leavePosition(getTable(), position);
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json(table.getPublicState(getTable()));
});

router.post('/bet', (req, res) => {
  const { position, amount } = req.body || {};
  if (position == null || position < 0 || position > 6) {
    return res.status(400).json({ error: 'Invalid position' });
  }
  const result = table.placeBet(getTable(), position, amount, getPlayerStack);
  if (!result.ok) return res.status(400).json({ error: result.error });
  if (result.debit) debitPlayer(getTable().positions[position].playerId, result.debit);
  res.json(table.getPublicState(getTable()));
});

router.post('/start-round', (req, res) => {
  const result = table.startRound(getTable(), debitPlayer);
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json(table.getPublicState(getTable()));
});

router.post('/action', (req, res) => {
  const { position, action, handIndex = 0 } = req.body || {};
  if (position == null || position < 0 || position > 6) {
    return res.status(400).json({ error: 'Invalid position' });
  }
  const t = getTable();
  let result;
  switch (action) {
    case 'hit':
      result = table.hit(t, position, handIndex, getPlayerStack);
      break;
    case 'stand':
      result = table.stand(t, position, handIndex);
      break;
    case 'double':
      result = table.doubleDown(t, position, handIndex, getPlayerStack);
      if (result.ok && result.debit) debitPlayer(t.positions[position].playerId, result.debit);
      break;
    case 'split':
      result = table.split(t, position, handIndex, getPlayerStack);
      if (result.ok && result.debit) debitPlayer(t.positions[position].playerId, result.debit);
      break;
    default:
      return res.status(400).json({ error: 'Invalid action' });
  }
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json(table.getPublicState(t));
});

router.post('/new-round', (req, res) => {
  const result = table.newRound(getTable(), creditPlayer);
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json(table.getPublicState(getTable()));
});

export default router;
