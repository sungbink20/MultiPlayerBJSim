import { createDeck, shuffle, draw } from './deck.js';
import { handValue, isBlackjack, isBust, isSoft17 } from './rules.js';

const NUM_POSITIONS = 7;
const PHASES = Object.freeze({
  betting: 'betting',
  playerTurns: 'playerTurns',
  dealerTurn: 'dealerTurn',
  payout: 'payout',
});

function createEmptyPosition() {
  return {
    playerId: null,
    playerName: null,
    bet: 0,
    hands: [[]],
    status: 'empty',
    payout: 0,
  };
}

function createPositionState() {
  const positions = [];
  for (let i = 0; i < NUM_POSITIONS; i++) {
    positions.push(createEmptyPosition());
  }
  return positions;
}

export function createTable() {
  const deck = shuffle(createDeck(6));
  return {
    deck,
    positions: createPositionState(),
    dealerHand: [],
    phase: PHASES.betting,
    currentPositionIndex: 0,
    currentHandIndex: 0,
    dealerRevealed: false,
  };
}

export function getPositionsWithBets(table) {
  return table.positions
    .map((p, i) => ({ ...p, positionIndex: i }))
    .filter(p => p.playerId != null && p.bet > 0);
}

export function joinPosition(table, positionIndex, playerId, playerName) {
  if (positionIndex < 0 || positionIndex >= NUM_POSITIONS) return { ok: false, error: 'Invalid position' };
  if (table.phase !== PHASES.betting) return { ok: false, error: 'Can only join during betting' };
  const alreadyAt = table.positions.findIndex((pos) => pos.playerId === playerId);
  if (alreadyAt >= 0) return { ok: false, error: 'You are already at seat ' + (alreadyAt + 1) };
  const p = table.positions[positionIndex];
  if (p.playerId != null) return { ok: false, error: 'Seat taken' };
  p.playerId = playerId;
  p.playerName = playerName ?? 'Player';
  p.bet = 0;
  p.hands = [[]];
  p.status = 'waiting_bet';
  p.payout = 0;
  return { ok: true };
}

export function leavePosition(table, positionIndex) {
  if (positionIndex < 0 || positionIndex >= NUM_POSITIONS) return { ok: false, error: 'Invalid position' };
  if (table.phase !== PHASES.betting) return { ok: false, error: 'Can only leave during betting' };
  const p = table.positions[positionIndex];
  p.playerId = null;
  p.playerName = null;
  p.bet = 0;
  p.hands = [[]];
  p.status = 'empty';
  p.payout = 0;
  return { ok: true };
}

export function placeBet(table, positionIndex, amount, getPlayerStack) {
  if (table.phase !== PHASES.betting) return { ok: false, error: 'Not in betting phase' };
  if (positionIndex < 0 || positionIndex >= NUM_POSITIONS) return { ok: false, error: 'Invalid position' };
  const p = table.positions[positionIndex];
  if (p.playerId == null) return { ok: false, error: 'No player at position' };
  if (amount <= 0 || !Number.isInteger(amount)) return { ok: false, error: 'Invalid bet amount' };
  const stack = getPlayerStack(p.playerId);
  if (stack == null || stack < amount) return { ok: false, error: 'Insufficient stack' };
  p.bet = amount;
  p.hands = [[]];
  p.status = 'bet_placed';
  p.payout = 0;
  return { ok: true, debit: amount };
}

export function startRound(table, debitPlayer) {
  if (table.phase !== PHASES.betting) return { ok: false, error: 'Not in betting phase' };
  const withBets = getPositionsWithBets(table);
  if (withBets.length === 0) return { ok: false, error: 'No bets placed' };

  withBets.forEach(({ positionIndex, bet }) => {
    debitPlayer(table.positions[positionIndex].playerId, bet);
  });

  if (table.deck.length < 20) {
    table.deck = shuffle(createDeck(6));
  }

  table.dealerHand = [];
  table.dealerRevealed = false;

  const { cards: c1, deck: d1 } = draw(table.deck, 1);
  table.deck = d1;
  table.dealerHand.push(c1[0]);

  for (let i = 0; i < NUM_POSITIONS; i++) {
    const p = table.positions[i];
    if (p.playerId == null || p.bet === 0) continue;
    const { cards: card1, deck: d2 } = draw(table.deck, 1);
    table.deck = d2;
    p.hands = [[card1[0]]];
  }

  const { cards: c2, deck: d3 } = draw(table.deck, 1);
  table.deck = d3;
  table.dealerHand.push(c2[0]);

  for (let i = 0; i < NUM_POSITIONS; i++) {
    const p = table.positions[i];
    if (p.playerId == null || p.bet === 0) continue;
    const { cards: card2, deck: d4 } = draw(table.deck, 1);
    table.deck = d4;
    p.hands[0].push(card2[0]);
  }

  const dealerBj = isBlackjack(table.dealerHand);
  if (dealerBj) {
    table.dealerRevealed = true;
  }

  for (let i = 0; i < NUM_POSITIONS; i++) {
    const p = table.positions[i];
    if (p.playerId == null || p.bet === 0) continue;
    const hand = p.hands[0];
    if (isBlackjack(hand)) {
      p.status = 'blackjack';
      if (dealerBj) {
        p.payout = p.bet;
      } else {
        p.payout = p.bet + Math.floor(p.bet * 1.5);
      }
    } else if (dealerBj) {
      p.status = 'lose';
      p.payout = 0;
    } else {
      p.status = 'playing';
    }
  }

  const allDone = table.positions.every(p => {
    if (p.playerId == null || p.bet === 0) return true;
    return p.status !== 'playing';
  });

  if (allDone && !dealerBj) {
    table.phase = PHASES.dealerTurn;
    runDealerTurn(table);
    return { ok: true };
  }

  if (dealerBj) {
    table.phase = PHASES.payout;
    return { ok: true };
  }

  table.phase = PHASES.playerTurns;
  table.currentPositionIndex = -1;
  table.currentHandIndex = -1;
  advanceToNextPlaying(table);
  return { ok: true };
}

function advanceToNextPlaying(table) {
  const startPos = table.currentPositionIndex;
  const startHi = table.currentHandIndex;
  for (let pos = startPos < 0 ? 0 : startPos; pos < NUM_POSITIONS; pos++) {
    const startHandIndex = (pos === startPos && startHi >= 0) ? startHi + 1 : 0;
    const p = table.positions[pos];
    if (p.playerId == null || p.status !== 'playing') continue;
    for (let hi = startHandIndex; hi < p.hands.length; hi++) {
      const hand = p.hands[hi];
      if (isBust(hand)) continue;
      if (handValue(hand) === 21 || hand.length >= 5) continue;
      table.currentPositionIndex = pos;
      table.currentHandIndex = hi;
      return;
    }
  }
  table.phase = PHASES.dealerTurn;
  runDealerTurn(table);
}

function runDealerTurn(table) {
  table.dealerRevealed = true;
  while (true) {
    const v = handValue(table.dealerHand);
    if (v >= 17 && !isSoft17(table.dealerHand)) break;
    const { cards, deck } = draw(table.deck, 1);
    table.dealerHand.push(cards[0]);
    table.deck = deck;
  }
  table.phase = PHASES.payout;
  resolvePayouts(table);
}

function resolvePayouts(table) {
  const dealerVal = handValue(table.dealerHand);
  const dealerBust = dealerVal > 21;

  for (const p of table.positions) {
    if (p.playerId == null || p.bet === 0) continue;
    if (p.status === 'blackjack') continue;
    if (p.status === 'lose') continue;

    let totalPayout = 0;
    for (const hand of p.hands) {
      if (isBust(hand)) {
        totalPayout += 0;
      } else if (dealerBust) {
        totalPayout += p.bet + (p.bet / p.hands.length);
      } else {
        const playerVal = handValue(hand);
        if (playerVal > dealerVal) {
          totalPayout += p.bet + (p.bet / p.hands.length);
        } else if (playerVal === dealerVal) {
          totalPayout += p.bet / p.hands.length;
        }
      }
    }
    p.payout = Math.round(totalPayout);
    p.status = 'settled';
  }
}

export function hit(table, positionIndex, handIndex, getPlayerStack) {
  if (table.phase !== PHASES.playerTurns) return { ok: false, error: 'Not player turn' };
  if (positionIndex !== table.currentPositionIndex || handIndex !== table.currentHandIndex) {
    return { ok: false, error: 'Not your turn' };
  }
  const p = table.positions[positionIndex];
  const hand = p.hands[handIndex];
  if (isBust(hand) || handValue(hand) === 21) return { ok: false, error: 'Hand already done' };

  const { cards, deck } = draw(table.deck, 1);
  table.deck = deck;
  hand.push(cards[0]);

  if (isBust(hand)) {
    p.status = 'playing';
    advanceToNextPlaying(table);
    return { ok: true };
  }
  if (handValue(hand) === 21 || hand.length >= 5) {
    advanceToNextPlaying(table);
    return { ok: true };
  }
  return { ok: true };
}

export function stand(table, positionIndex, handIndex) {
  if (table.phase !== PHASES.playerTurns) return { ok: false, error: 'Not player turn' };
  if (positionIndex !== table.currentPositionIndex || handIndex !== table.currentHandIndex) {
    return { ok: false, error: 'Not your turn' };
  }
  const p = table.positions[positionIndex];
  const hand = p.hands[handIndex];
  if (isBust(hand)) return { ok: false, error: 'Hand already bust' };
  advanceToNextPlaying(table);
  return { ok: true };
}

export function doubleDown(table, positionIndex, handIndex, getPlayerStack) {
  if (table.phase !== PHASES.playerTurns) return { ok: false, error: 'Not player turn' };
  if (positionIndex !== table.currentPositionIndex || handIndex !== table.currentHandIndex) {
    return { ok: false, error: 'Not your turn' };
  }
  const p = table.positions[positionIndex];
  const hand = p.hands[handIndex];
  if (hand.length !== 2) return { ok: false, error: 'Can only double on first two cards' };
  const extra = p.bet / p.hands.length;
  const stack = getPlayerStack(p.playerId);
  if (stack == null || stack < extra) return { ok: false, error: 'Insufficient stack' };

  p.bet += extra;

  const { cards, deck } = draw(table.deck, 1);
  table.deck = deck;
  hand.push(cards[0]);

  advanceToNextPlaying(table);
  return { ok: true, debit: extra };
}

export function split(table, positionIndex, handIndex, getPlayerStack) {
  if (table.phase !== PHASES.playerTurns) return { ok: false, error: 'Not player turn' };
  if (positionIndex !== table.currentPositionIndex || handIndex !== table.currentHandIndex) {
    return { ok: false, error: 'Not your turn' };
  }
  const p = table.positions[positionIndex];
  const hand = p.hands[handIndex];
  if (hand.length !== 2 || cardValue(hand[0]) !== cardValue(hand[1])) {
    return { ok: false, error: 'Can only split matching values' };
  }
  const extraBet = p.bet / p.hands.length;
  const stack = getPlayerStack(p.playerId);
  if (stack == null || stack < extraBet) return { ok: false, error: 'Insufficient stack' };

  const card = hand.pop();
  p.hands.splice(handIndex + 1, 0, [card]);
  p.bet += extraBet;

  const { cards, deck } = draw(table.deck, 1);
  table.deck = deck;
  hand.push(cards[0]);
  const { cards: cards2, deck: deck2 } = draw(table.deck, 1);
  table.deck = deck2;
  p.hands[handIndex + 1].push(cards2[0]);

  if (handValue(hand) === 21) advanceToNextPlaying(table);
  return { ok: true, debit: extraBet };
}

function cardValue(card) {
  const v = { A: 11, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 10, Q: 10, K: 10 };
  return v[card.rank] ?? 0;
}

export function newRound(table, creditPlayer) {
  if (table.phase !== PHASES.payout) return { ok: false, error: 'Round not finished' };

  const joined = table.positions.map((p, i) => ({ positionIndex: i, playerId: p.playerId, playerName: p.playerName })).filter(x => x.playerId != null);

  for (const p of table.positions) {
    if (p.playerId != null && p.payout > 0) {
      creditPlayer(p.playerId, p.payout);
    }
  }

  table.positions = createPositionState();
  table.dealerHand = [];
  table.phase = PHASES.betting;
  table.currentPositionIndex = 0;
  table.currentHandIndex = 0;
  table.dealerRevealed = false;

  for (const { positionIndex, playerId, playerName } of joined) {
    table.positions[positionIndex].playerId = playerId;
    table.positions[positionIndex].playerName = playerName;
    table.positions[positionIndex].status = 'waiting_bet';
  }

  return { ok: true };
}

export function getPublicState(table) {
  return {
    positions: table.positions.map((p, i) => ({
      positionIndex: i,
      playerId: p.playerId,
      playerName: p.playerName,
      bet: p.bet,
      hands: p.hands,
      status: p.status,
      payout: p.payout,
    })),
    dealerHand: table.dealerRevealed ? table.dealerHand : [table.dealerHand[0], { hidden: true }],
    phase: table.phase,
    currentPositionIndex: table.currentPositionIndex,
    currentHandIndex: table.currentHandIndex,
  };
}
