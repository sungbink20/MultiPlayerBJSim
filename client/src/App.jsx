import { useState, useEffect, useCallback } from 'react';
import * as api from './api';
import './App.css';

function Card({ card }) {
  if (card?.hidden) return <div className="card card-back" />;
  const rank = card?.rank ?? '';
  const suit = card?.suit ?? '';
  const red = suit === 'hearts' || suit === 'diamonds';
  return (
    <div className={`card ${red ? 'red' : ''}`} title={`${rank} ${suit}`}>
      <span className="rank">{rank}</span>
      <span className="suit">{suit === 'hearts' ? '♥' : suit === 'diamonds' ? '♦' : suit === 'clubs' ? '♣' : '♠'}</span>
    </div>
  );
}

function Hand({ hand }) {
  return (
    <div className="hand">
      {hand.map((c, i) => (
        <Card key={i} card={c} />
      ))}
    </div>
  );
}

function Seat({ position, seat, gameState, player, onJoin, onLeave, onBet, onStartRound, onAction, onNewRound, refreshState }) {
  const isBetting = gameState?.phase === 'betting';
  const isMyTurn =
    gameState?.phase === 'playerTurns' &&
    gameState.currentPositionIndex === position &&
    seat?.status === 'playing';
  const isPayout = gameState?.phase === 'payout';
  const hasPlayer = seat?.playerId != null;
  const isMe = player && seat?.playerId === player.id;
  const currentPlayerSeatIndex = gameState?.positions?.findIndex((p) => p.playerId === player?.id) ?? -1;
  const canJoin = !hasPlayer && (currentPlayerSeatIndex < 0);
  const canBet = hasPlayer && isBetting && seat?.status === 'waiting_bet' && isMe;
  const allBetsPlaced =
    isBetting &&
    gameState?.positions?.filter((p) => p.playerId && p.bet > 0).length > 0 &&
    gameState?.positions?.every((p) => !p.playerId || p.bet > 0 || p.status === 'empty');

  const [betAmount, setBetAmount] = useState(100);
  const [actionError, setActionError] = useState('');

  const doBet = async () => {
    setActionError('');
    try {
      await api.bet(position, betAmount);
      refreshState();
    } catch (e) {
      setActionError(e.message);
    }
  };

  const doAction = async (actionName, handIndex = 0) => {
    setActionError('');
    try {
      await api.action(position, actionName, handIndex);
      refreshState();
    } catch (e) {
      setActionError(e.message);
    }
  };

  return (
    <div className={`seat seat-${position} ${isMyTurn ? 'active' : ''}`}>
      <div className="seat-label">Seat {position + 1}</div>
      {!hasPlayer && (
        <div className="seat-empty">
          <button onClick={() => onJoin(position)} disabled={!canJoin} title={!canJoin ? 'You can only sit at one seat' : ''}>
            Join
          </button>
        </div>
      )}
      {hasPlayer && (
        <>
          <div className="seat-player">
            {seat.playerName}
            {isMe && ' (you)'}
          </div>
          {(seat.totalProfitLoss != null || seat.playerStack != null) && (
            <div className="seat-stats">
              {seat.playerStack != null && <span className="seat-stack">Stack: {seat.playerStack}</span>}
              {seat.totalProfitLoss != null && (
                <span className={`seat-pl ${seat.totalProfitLoss >= 0 ? 'win' : 'lose'}`}>
                  P/L: {seat.totalProfitLoss >= 0 ? '+' : ''}{seat.totalProfitLoss}
                </span>
              )}
            </div>
          )}
          {canBet && (
            <div className="seat-bet">
              <input
                type="number"
                min={1}
                value={betAmount}
                onChange={(e) => setBetAmount(Number(e.target.value) || 0)}
              />
              <button onClick={doBet}>Bet</button>
            </div>
          )}
          {seat.hands?.map((hand, hi) => (
            <div key={hi} className="seat-hands">
              <Hand hand={hand} />
              {isMyTurn && isMe && gameState?.currentHandIndex === hi && (
                <div className="seat-actions">
                  <button onClick={() => doAction('hit', hi)}>Hit</button>
                  <button onClick={() => doAction('stand', hi)}>Stand</button>
                  {hand.length === 2 && (
                    <>
                      <button onClick={() => doAction('double', hi)}>Double</button>
                      {hand[0]?.rank === hand[1]?.rank && (
                        <button onClick={() => doAction('split', hi)}>Split</button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
          {seat.bet > 0 && <div className="seat-bet-amount">Bet: {seat.bet}</div>}
          {isPayout && seat.payout !== undefined && (
            <div className={`seat-payout ${seat.payout > seat.bet ? 'win' : seat.payout < seat.bet ? 'lose' : ''}`}>
              {seat.payout > seat.bet ? '+' : ''}{seat.payout - seat.bet}
            </div>
          )}
          {isBetting && isMe && (
            <button className="leave-btn" onClick={() => onLeave(position)}>Leave</button>
          )}
          {actionError && <div className="seat-error">{actionError}</div>}
        </>
      )}
    </div>
  );
}

export default function App() {
  const [gameState, setGameState] = useState(null);
  const [player, setPlayer] = useState(null);
  const [playerStack, setPlayerStack] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [joinModal, setJoinModal] = useState(false);
  const [playerName, setPlayerName] = useState('');
  const [initialStack, setInitialStack] = useState(1000);
  const [joinPosition, setJoinPosition] = useState(null);

  const refreshState = useCallback(async () => {
    try {
      const state = await api.getState();
      setGameState(state);
      setError('');
      if (player?.id) {
        const p = await api.getPlayer(player.id);
        setPlayer(p);
        setPlayerStack(p.stack);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [player?.id]);

  useEffect(() => {
    refreshState();
    const t = setInterval(refreshState, 2000);
    const timeout = setTimeout(() => setLoading(false), 3000);
    return () => {
      clearInterval(t);
      clearTimeout(timeout);
    };
  }, [refreshState]);

  const handleJoinClick = (position) => {
    if (player) {
      setJoinPosition(position);
      doJoin(position);
    } else {
      setJoinPosition(position);
      setJoinModal(true);
    }
  };

  const doJoin = async (position) => {
    setError('');
    try {
      let p = player;
      if (!p) {
        const name = playerName.trim();
        if (!name) {
          setError('Enter your name');
          return;
        }
        p = await api.createPlayer(name, initialStack);
        setPlayer(p);
        setPlayerStack(p.stack);
      }
      await api.join(position, p.id, p.name);
      setJoinModal(false);
      setJoinPosition(null);
      setPlayerName('');
      setInitialStack(1000);
      refreshState();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleLeave = async (position) => {
    setError('');
    try {
      await api.leave(position);
      refreshState();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleStartRound = async () => {
    setError('');
    try {
      await api.startRound();
      refreshState();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleNewRound = async () => {
    setError('');
    try {
      await api.newRound();
      refreshState();
      if (player?.id) {
        const p = await api.getPlayer(player.id);
        setPlayerStack(p.stack);
      }
    } catch (e) {
      setError(e.message);
    }
  };

  const isBetting = gameState?.phase === 'betting';
  const isPayout = gameState?.phase === 'payout';
  const canStartRound =
    isBetting &&
    gameState?.positions?.some((p) => p.playerId && p.bet > 0);

  const emptySeat = {
    playerId: null,
    playerName: null,
    bet: 0,
    hands: [[]],
    status: 'empty',
    payout: 0,
  };
  const positions = gameState?.positions ?? Array.from({ length: 7 }, (_, i) => ({ ...emptySeat, positionIndex: i }));
  const safeGameState = gameState ?? { phase: 'betting', positions, dealerHand: [], currentPositionIndex: 0, currentHandIndex: 0 };

  if (loading && !gameState) return <div className="app-loading">Loading...</div>;

  return (
    <div className="app">
      <header className="app-header">
        <h1>Blackjack</h1>
        {player && (
          <div className="player-info">
            <span>{player.name}</span>
            <span>Stack: {playerStack ?? player.stack}</span>
            <span>P/L: {player.totalProfitLoss != null ? (player.totalProfitLoss >= 0 ? '+' : '') + player.totalProfitLoss : '—'}</span>
          </div>
        )}
      </header>
      {error && <div className="global-error">{error}</div>}

      <div className="table">
        <div className="dealer-area">
          <div className="dealer-label">Dealer</div>
          <div className="dealer-hand">
            {safeGameState.dealerHand?.map((c, i) => (
              <Card key={i} card={c} />
            ))}
          </div>
        </div>
        <div className="seats">
          {positions.map((seat, i) => (
            <Seat
              key={i}
              position={i}
              seat={seat}
              gameState={safeGameState}
              player={player}
              onJoin={handleJoinClick}
              onLeave={handleLeave}
              onBet={() => {}}
              onStartRound={handleStartRound}
              onAction={() => {}}
              onNewRound={handleNewRound}
              refreshState={refreshState}
            />
          ))}
        </div>
      </div>

      <div className="table-actions">
        {canStartRound && <button onClick={handleStartRound}>Deal</button>}
        {isPayout && <button onClick={handleNewRound}>New Round</button>}
      </div>

      {joinModal && (
        <div className="modal-overlay" onClick={() => setJoinModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Join the table</h3>
            <label>
              Your name
              <input
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Your name"
                onKeyDown={(e) => e.key === 'Enter' && doJoin(joinPosition)}
              />
            </label>
            <label>
              Starting stack
              <div className="stack-options">
                {[500, 1000, 2000, 5000, 10000].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={initialStack === n ? 'stack-option active' : 'stack-option'}
                    onClick={() => setInitialStack(n)}
                  >
                    {n.toLocaleString()}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  placeholder="Custom"
                  value={[500, 1000, 2000, 5000, 10000].includes(initialStack) ? '' : initialStack}
                  onChange={(e) => setInitialStack(Number(e.target.value) || 1000)}
                  className="stack-custom"
                />
              </div>
            </label>
            <div className="modal-actions">
              <button onClick={() => doJoin(joinPosition)}>Join</button>
              <button onClick={() => setJoinModal(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
