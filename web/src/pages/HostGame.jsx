import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { useCloudSocket } from '../hooks/useCloudSocket'

const BG_COLOURS = ['#e21b3c', '#1368ce', '#d89e00', '#26890c']

const COLS = 8, ROWS = 6, TOTAL = COLS * ROWS

function ProgressiveTileImage({ src, timeLimit, questionEnded, style }) {
  const [revealedTiles, setRevealedTiles] = useState(new Set())
  const [tileOrder, setTileOrder] = useState([])
  const intervalRef = useRef(null)

  useEffect(() => {
    // Build a shuffled order of tile indices for this question
    const indices = Array.from({ length: TOTAL }, (_, i) => i)
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]]
    }
    setTileOrder(indices)
    setRevealedTiles(new Set())
    clearInterval(intervalRef.current)
    // Reveal ~75% of tiles progressively; last 25% only on questionEnded
    const autoReveal = Math.floor(TOTAL * 0.9)
    const ms = (timeLimit * 1000 * 0.55) / autoReveal
    let count = 0
    intervalRef.current = setInterval(() => {
      count++
      setRevealedTiles(prev => new Set([...prev, indices[count - 1]]))
      if (count >= autoReveal) clearInterval(intervalRef.current)
    }, ms)
    return () => clearInterval(intervalRef.current)
  }, [src, timeLimit])

  useEffect(() => {
    if (questionEnded) {
      clearInterval(intervalRef.current)
      setRevealedTiles(new Set(Array.from({ length: TOTAL }, (_, i) => i)))
    }
  }, [questionEnded])

  return (
    <div style={{ ...style, position: 'relative' }}>
      <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
      {tileOrder.map((tileIdx, _) => {
        if (revealedTiles.has(tileIdx)) return null
        const col = tileIdx % COLS
        const row = Math.floor(tileIdx / COLS)
        return (
          <div key={tileIdx} style={{
            position: 'absolute',
            left: `${col * (100 / COLS)}%`,
            top: `${row * (100 / ROWS)}%`,
            width: `${100 / COLS}%`,
            height: `${100 / ROWS}%`,
            background: '#1a1a2e',
            transition: 'opacity 0.3s ease',
          }} />
        )
      })}
    </div>
  )
}

const PREVIEW_PLAYERS = [
  { name: 'Alice', avatar: '🦁' },
  { name: 'Bob',   avatar: '🐯' },
  { name: 'Carol', avatar: '🦊' },
  { name: 'Dave',  avatar: '🐸' },
  { name: 'Eve',   avatar: '🐧' },
]

export default function HostGame() {
  const { quizId } = useParams()
  const navigate = useNavigate()
  const fakePlayers = useRef([])

  const [phase, setPhase]                   = useState('lobby')
  const [gamePin, setGamePin]               = useState(null)
  const [players, setPlayers]               = useState([])
  const [currentQuestion, setCurrentQuestion] = useState(null)
  const [answerCount, setAnswerCount]       = useState(0)
  const [answeredPlayers, setAnsweredPlayers] = useState(new Map())
  const [disconnectedPlayers, setDisconnectedPlayers] = useState(new Set())
  const [leaderboard, setLeaderboard]       = useState([])
  const [timeLeft, setTimeLeft]             = useState(0)
  const [questionEnded, setQuestionEnded]   = useState(false)
  const [completedQuestions, setCompletedQuestions] = useState(new Set())
  const [totalQuestions, setTotalQuestions] = useState(0)
  const [error, setError]                   = useState(null)
  // Use the current page's origin for QR codes so it works on both cloud
  // (https://home-quiz.battyesoft.workers.dev) and any future custom domain.
  const baseUrl = window.location.origin
  const [showPinOverlay, setShowPinOverlay] = useState(false)
  const timerRef = useRef(null)
  const leaderboardTimerRef = useRef(null)

  // Always use cloud WebSocket
  const socket = useCloudSocket(gamePin)

  // Fetch LAN IP from backend so the QR code works from any host opening
  useEffect(() => {
  }, [])

  // Reveal answer early if all real players have answered
  useEffect(() => {
    if (phase !== 'question') return
    if (players.length === 0) return  // no real players, let timer run
    if (answeredPlayers.size >= players.length) {
      clearInterval(timerRef.current)
      setQuestionEnded(true)
    }
  }, [answeredPlayers, players, phase])

  // Reveal the correct answer only after timeLeft has rendered as 0
  useEffect(() => {
    if (timeLeft === 0 && phase === 'question') {
      setQuestionEnded(true)
    }
  }, [timeLeft, phase])

  // Create game on mount — reuse an existing waiting game if one was stored in
  // sessionStorage (survives a page refresh, cleared when the game ends).
  useEffect(() => {
    const storageKey = `homeQuizGamePin_${quizId}`
    const storedPin = sessionStorage.getItem(storageKey)

    const reconnectOrCreate = async () => {
      if (storedPin) {
        // Check if the stored game is still in a usable state
        try {
          const r = await fetch(`/api/games/${storedPin}`)
          if (r.ok) {
            const data = await r.json()
            if (data.state === 'waiting' || data.state === 'active') {
              // Pre-populate the player list from the REST response so the
              // lobby shows immediately without waiting for lobby_ready.
              if (data.players?.length > 0) {
                setPlayers(data.players.map(p => p.name ?? p))
              }
              setGamePin(storedPin)
              socket.emit('host_join', { gamePin: storedPin, quizId })
              return
            }
          }
        } catch (_) {}
        // Stored PIN is gone or ended — fall through to create a new game
        sessionStorage.removeItem(storageKey)
      }

      // Create a fresh game
      try {
        const r = await fetch('/api/games', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quizId }),
        })
        const data = await r.json()
        sessionStorage.setItem(storageKey, data.gamePin)
        setGamePin(data.gamePin)
        socket.emit('host_join', { gamePin: data.gamePin, quizId })
      } catch (_) {
        setError('Failed to create game')
      }
    }

    reconnectOrCreate()
  }, [quizId])

  // Socket listeners
  useEffect(() => {
    // Re-join the game room whenever the socket (re)connects.
    // socket.io gives a new socket ID on each reconnect, so the host must
    // re-emit host_join to get back into the room and update host_socket_id.
    const onConnect = () => {
      if (gamePin) {
        socket.emit('host_join', { gamePin, quizId })
      }
    }

    const onPlayerJoined = ({ players: pl, playerName }) => {
      if (pl) {
        setPlayers(pl.map(p => p.name ?? p))
      } else if (playerName) {
        setPlayers(prev => [...prev, playerName])
      }
      // Clear disconnect indicator whenever a player (re)joins — works whether
      // the event carries a full player list, a name, or both.
      if (playerName) {
        setDisconnectedPlayers(prev => { const n = new Set(prev); n.delete(playerName); return n })
      }
    }
    const onQuestion = (data) => {
      clearTimeout(leaderboardTimerRef.current)  // cancel any pending leaderboard transition
      setPhase('question')
      setCurrentQuestion(data)
      setAnswerCount(0)
      setAnsweredPlayers(new Map())
      setDisconnectedPlayers(new Set())  // clear on each new question
      setQuestionEnded(false)
      if (data.totalQuestions) setTotalQuestions(data.totalQuestions)
      clearInterval(timerRef.current)
      setTimeLeft(data.timeLimit ?? 20)
      timerRef.current = setInterval(() => {
        setTimeLeft(t => {
          if (t <= 1) {
            clearInterval(timerRef.current)
            return 0
          }
          return t - 1
        })
      }, 1000)
    }
    const onAnswerCount = ({ count }) => setAnswerCount(count)
    const onPlayerAnswered = ({ playerName, correct }) => {
      setAnsweredPlayers(prev => new Map([...prev, [playerName, { correct }]]))
    }
    const onPlayerDisconnected = ({ playerName }) => {
      setDisconnectedPlayers(prev => new Set([...prev, playerName]))
    }
    const onLeaderboard = ({ leaderboard: lb, questionIndex }) => {
      clearInterval(timerRef.current)
      clearTimeout(leaderboardTimerRef.current)
      // Reveal the correct answer immediately so the host sees ✓ before the scores screen
      setQuestionEnded(true)
      if (questionIndex != null) setCompletedQuestions(prev => new Set([...prev, questionIndex]))
      const combined = [...(lb || []), ...fakePlayers.current].sort((a, b) => b.score - a.score)
      setLeaderboard(combined)
      // Brief pause (1.5 s) so the host can see the revealed answer before the leaderboard
      leaderboardTimerRef.current = setTimeout(() => setPhase('leaderboard'), 1500)
    }
    const onGameEnded = ({ leaderboard: lb }) => {
      clearInterval(timerRef.current)
      clearTimeout(leaderboardTimerRef.current)
      // Mark all questions complete on game end
      setCompletedQuestions(prev => {
        const all = new Set(prev)
        for (let i = 0; i < totalQuestions; i++) all.add(i)
        return all
      })
      const combined = [...(lb || []), ...fakePlayers.current].sort((a, b) => b.score - a.score)
      setLeaderboard(combined)
      setPhase('ended')
      // Clear stored PIN so the next visit creates a fresh game
      sessionStorage.removeItem(`homeQuizGamePin_${quizId}`)
    }

    const onLobbyReady = ({ players: pl }) => {
      if (pl) setPlayers(pl.map(p => p.name ?? p))
    }

    socket.on('connect',            onConnect)
    socket.on('lobby_ready',        onLobbyReady)
    socket.on('player_joined',      onPlayerJoined)
    socket.on('question',           onQuestion)
    socket.on('answer_count',       onAnswerCount)
    socket.on('player_answered',    onPlayerAnswered)
    socket.on('player_disconnected',onPlayerDisconnected)
    socket.on('leaderboard',        onLeaderboard)
    socket.on('game_ended',         onGameEnded)

    return () => {
      socket.off('connect',            onConnect)
      socket.off('lobby_ready',        onLobbyReady)
      socket.off('player_joined',      onPlayerJoined)
      socket.off('question',           onQuestion)
      socket.off('answer_count',       onAnswerCount)
      socket.off('player_answered',    onPlayerAnswered)
      socket.off('player_disconnected',onPlayerDisconnected)
      socket.off('leaderboard',        onLeaderboard)
      socket.off('game_ended',         onGameEnded)
      clearInterval(timerRef.current)
      clearTimeout(leaderboardTimerRef.current)
    }
  }, [gamePin])

  const [shuffleOn, setShuffleOn] = useState(false)

  const startGame = () => {
    if (players.length === 0) {
      const fake = PREVIEW_PLAYERS.map(p => ({
        ...p,
        score: Math.floor(Math.random() * 5000) + 500,
      })).sort((a, b) => b.score - a.score)
      fakePlayers.current = fake
    }
    socket.emit('host_start_game', { gamePin, quizId, shuffle: shuffleOn })
  }
  const nextQuestion = () => socket.emit('host_next_question', { gamePin })
  const returnToLobby = () => {
    sessionStorage.removeItem(`homeQuizGamePin_${quizId}`)
    fakePlayers.current = []
    window.location.reload()
  }

  // ── Error / loading ──────────────────────────────────────────────────────

  if (error) return (
    <div className="page">
      <div className="card" style={{ borderLeft: '4px solid #e21b3c' }}><p>{error}</p></div>
      <button className="btn btn-secondary" style={{ marginTop: '1rem' }} onClick={() => navigate('/')}>Home</button>
    </div>
  )

  if (!gamePin) return (
    <div className="page"><p style={{ color: '#aaa' }}>Creating game…</p></div>
  )

  // ── PIN / QR overlay (available during all game phases) ─────────────────
  const pinOverlay = showPinOverlay ? (
    <div
      onClick={() => setShowPinOverlay(false)}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(0,0,0,0.85)',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        gap: '1rem', cursor: 'pointer',
      }}
    >
      <p style={{ color: '#aaa', fontSize: '0.85rem', margin: 0 }}>Tap anywhere to close</p>
      <p style={{ color: '#fff', fontSize: '1rem', fontWeight: 700, margin: 0 }}>
        Game PIN: <span style={{ fontSize: '3rem', letterSpacing: '0.15em', color: '#864cbf' }}>{gamePin}</span>
      </p>
      <QRCodeSVG
        value={`${baseUrl}/play?pin=${gamePin}`}
        size={220}
        bgColor="#2d2d4e"
        fgColor="#fff"
        style={{ borderRadius: '12px', padding: '12px', background: '#2d2d4e' }}
      />
      <p style={{ color: '#aaa', fontSize: '0.8rem', margin: 0 }}>
        {baseUrl}/play?pin={gamePin}
      </p>
    </div>
  ) : null

  // ── Lobby ────────────────────────────────────────────────────────────────

  if (phase === 'lobby') return (
    <div className="page" style={{ textAlign: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: '0.5rem' }}>
        <button
          onClick={() => navigate('/')}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#aaa', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.3rem', padding: '0.25rem 0' }}
        >
          ← Back
        </button>
      </div>
      <h1 className="page-title">
        Game Lobby
      </h1>
      <div style={{ background: '#864cbf', borderRadius: '16px', padding: '1.5rem 2rem', display: 'inline-block', marginBottom: '1.5rem' }}>
        <p style={{ fontSize: '1rem', fontWeight: 600, opacity: 0.8 }}>Game PIN</p>
        <p style={{ fontSize: '4rem', fontWeight: 900, letterSpacing: '0.15em' }}>{gamePin}</p>
      </div>

      <div style={{ marginBottom: '1.5rem' }}>
        <QRCodeSVG
          value={`${baseUrl}/play?pin=${gamePin}`}
          size={180}
          bgColor="#2d2d4e"
          fgColor="#fff"
          style={{ borderRadius: '12px', padding: '12px', background: '#2d2d4e' }}
        />
      </div>

      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <p style={{ fontWeight: 700, marginBottom: '0.8rem' }}>Players joined: {players.length}</p>
        {players.length === 0
          ? <p style={{ color: '#aaa' }}>Waiting for players…</p>
          : <ul style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: '0.4rem', justifyContent: 'center' }}>
              {players.map((p, i) => (
                <li key={i} style={{ background: '#864cbf', borderRadius: '20px', padding: '0.3rem 0.9rem', fontSize: '0.9rem' }}>
                  {p}
                </li>
              ))}
            </ul>
        }
      </div>

      <button className="btn btn-success" style={{ fontSize: '1.2rem', padding: '0.8rem 2.5rem' }}
        onClick={startGame}>
        Start Game →
      </button>
      {players.length === 0 && (
        <p style={{ color: '#aaa', marginTop: '0.5rem', fontSize: '0.85rem' }}>No players yet — preview players will be added automatically</p>
      )}

      {/* Shuffle toggle */}
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '1rem', cursor: 'pointer', fontSize: '0.9rem', color: shuffleOn ? '#d89e00' : '#aaa' }}>
        <span style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: '44px', height: '24px', borderRadius: '12px',
          background: shuffleOn ? '#d89e00' : 'rgba(255,255,255,0.15)',
          transition: 'background 0.2s',
          position: 'relative', flexShrink: 0,
        }}>
          <span style={{
            width: '18px', height: '18px', borderRadius: '50%', background: '#fff',
            position: 'absolute', left: shuffleOn ? '23px' : '3px',
            transition: 'left 0.2s',
          }} />
        </span>
        <input type="checkbox" checked={shuffleOn} onChange={e => setShuffleOn(e.target.checked)} style={{ display: 'none' }} />
        🔀 Shuffle questions
      </label>
      <button
        className="btn btn-secondary"
        style={{ marginTop: '1rem', fontSize: '0.9rem', opacity: 0.7 }}
        onClick={() => {
          sessionStorage.removeItem(`homeQuizGamePin_${quizId}`)
          window.location.reload()
        }}
      >
        ↺ New Game
      </button>
    </div>
  )

  // ── Question phase ───────────────────────────────────────────────────────

  if (phase === 'question' && currentQuestion) {
    const timeLimit  = currentQuestion.timeLimit ?? 20
    const pct        = (timeLeft / timeLimit) * 100
    const barColor   = pct > 60 ? '#26890c' : pct > 30 ? '#d89e00' : '#e21b3c'
    const isLastQ    = currentQuestion.totalQuestions &&
      (currentQuestion.questionIndex + 1 >= currentQuestion.totalQuestions)

    return (
      <div className="hg-question-screen"
        style={{ background: 'linear-gradient(160deg, #1a1a2e 0%, #2d2d4e 100%)' }}>
        {pinOverlay}

        {/* ── Top header ── */}
        <div style={{ padding: '1rem 1.5rem 0.5rem', flexShrink: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                onClick={returnToLobby}
                title="Back to lobby"
                style={{
                  background: 'rgba(255,255,255,0.1)',
                  border: 'none',
                  borderRadius: '20px',
                  padding: '0.3rem 0.8rem',
                  color: '#fff',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  opacity: 0.7,
                }}
              >
                ← Lobby
              </button>
              <button
                onClick={() => setShowPinOverlay(true)}
                title="Show PIN & QR code"
                style={{
                  background: 'rgba(255,255,255,0.1)',
                  border: 'none',
                  borderRadius: '20px',
                  padding: '0.3rem 0.8rem',
                  color: '#fff',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  opacity: 0.7,
                }}
              >
                📋 {gamePin}
              </button>
              <span style={{
                background: 'rgba(255,255,255,0.15)',
                borderRadius: '20px',
                padding: '0.3rem 1rem',
                fontWeight: 700,
                fontSize: '0.9rem',
              }}>
                Q{currentQuestion.questionIndex + 1}
                {currentQuestion.totalQuestions ? ` / ${currentQuestion.totalQuestions}` : ''}
              </span>
            </div>

            <span style={{
              fontSize: '2.5rem',
              fontWeight: 900,
              color: timeLeft <= 5 ? '#e21b3c' : '#fff',
              minWidth: '5rem',
              textAlign: 'center',
              transition: 'color 0.3s ease',
            }}>
              {timeLeft}s
            </span>

            {/* Next button moved to top right */}
            <button
              className="btn btn-primary"
              onClick={nextQuestion}
              style={{ fontSize: '0.95rem', padding: '0.5rem 1.3rem' }}
            >
              {isLastQ ? 'Next →' : 'Next →'}
            </button>
          </div>

          {/* Full-width colour-shifting timer bar */}
          <div style={{ height: '14px', background: 'rgba(255,255,255,0.15)', borderRadius: '7px', overflow: 'hidden' }}>
            <div style={{
              height: '100%',
              width: `${pct}%`,
              backgroundColor: barColor,
              borderRadius: '7px',
              transition: 'width 1s linear, background-color 0.5s ease',
            }} />
          </div>
        </div>

        {/* ── Main body: full-width column, sidebar overlaid ── */}
        <div className="hg-main-body">

          {/* Question text + image area — sidebar is bounded to this region only */}
          <div style={{ flex: '1 1 0', display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, position: 'relative' }}>

            {/* Question text + optional image (centred, takes remaining height) */}
            <div style={{
              flex: '1 1 0',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: (currentQuestion.imageUrl || currentQuestion.videoUrl) ? 'flex-start' : 'center',
              textAlign: 'center',
              padding: '0.5rem calc(180px + 0.5rem)',
              overflow: 'hidden',
            }}>
              <p style={{
                fontSize: 'clamp(1.4rem, 3vw, 2.4rem)',
                fontWeight: 900,
                lineHeight: 1.3,
                margin: 0,
                flexShrink: 0,
              }}>
                {currentQuestion.text}
              </p>
              {currentQuestion.videoUrl ? (
                <>
                  <video
                    src={currentQuestion.videoUrl}
                    autoPlay
                    loop
                    controls
                    muted={!!currentQuestion.musicUrl}
                    style={{
                    flex: '1 1 0',
                    minHeight: 0,
                    width: '100%',
                    maxWidth: '90%',
                    borderRadius: '12px',
                    marginTop: '0.75rem',
                  }}
                  />
                  {currentQuestion.musicUrl && (
                    <audio
                      key={currentQuestion.musicUrl}
                      src={currentQuestion.musicUrl}
                      autoPlay
                      loop
                      style={{ display: 'none' }}
                      onLoadedMetadata={e => {
                        if ((currentQuestion.musicStartTime ?? 0) > 0) {
                          e.target.currentTime = currentQuestion.musicStartTime
                        }
                      }}
                    />
                  )}
                </>
              ) : currentQuestion.imageUrl ? (
                <>
                  {currentQuestion.progressiveReveal ? (
                    <ProgressiveTileImage                      src={currentQuestion.imageUrl}
                      timeLimit={currentQuestion.timeLimit ?? 20}
                      questionEnded={questionEnded}
                      style={{
                        flex: '1 1 0',
                        minHeight: 0,
                        width: '100%',
                        maxWidth: '90%',
                        marginTop: '0.75rem',
                        borderRadius: '12px',
                        overflow: 'hidden',
                      }}
                    />
                  ) : (
                    <img
                      src={currentQuestion.imageUrl}
                      alt=""
                      style={{
                        flex: '1 1 0',
                        minHeight: 0,
                        width: '100%',
                        maxWidth: '90%',
                        borderRadius: '12px',
                        objectFit: 'contain',
                        marginTop: '0.75rem',
                      }}
                    />
                  )}
                  {currentQuestion.musicUrl && (
                    <audio
                      key={currentQuestion.musicUrl}
                      src={currentQuestion.musicUrl}
                      autoPlay
                      style={{ display: 'none' }}
                      onLoadedMetadata={e => {
                        if ((currentQuestion.musicStartTime ?? 0) > 0) {
                          e.target.currentTime = currentQuestion.musicStartTime
                        }
                      }}
                    />
                  )}
                </>
              ) : null}
            </div>

            {/* Left: question progress panel */}
            <div className="hg-question-sidebar">
              <p style={{                fontWeight: 700,
                fontSize: '0.85rem',
                borderBottom: '1px solid rgba(255,255,255,0.1)',
                paddingBottom: '0.5rem',
                marginBottom: '0.5rem',
                flexShrink: 0,
              }}>
                Questions
              </p>
              <div style={{ flex: '1 1 0', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                {Array.from({ length: totalQuestions || (currentQuestion?.totalQuestions ?? 1) }, (_, i) => {
                  const isCurrent  = i === currentQuestion?.questionIndex
                  const isDone     = completedQuestions.has(i)
                  return (
                    <div key={i}
                      ref={isCurrent ? (el => el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })) : null}
                      style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.25rem 0.4rem',
                      borderRadius: '6px',
                      background: isCurrent ? 'rgba(134,76,191,0.3)' : 'transparent',
                      fontSize: '0.82rem',
                      fontWeight: isCurrent ? 700 : 400,
                      border: isCurrent ? '1px solid rgba(134,76,191,0.6)' : '1px solid transparent',
                    }}>
                      <span>Q{i + 1}</span>
                      <span style={{ fontSize: '0.9rem' }}>
                        {isDone ? '✅' : isCurrent ? '▶' : '○'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Right: player answer tracker — stays within question/image region */}
            <div className="hg-player-sidebar">              {(() => {
                const fakenames = fakePlayers.current.map(p => `${p.avatar} ${p.name}`)
                const allPlayers = [...players, ...fakenames]
                return <>
                  <p style={{
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    borderBottom: '1px solid rgba(255,255,255,0.1)',
                    paddingBottom: '0.5rem',
                    marginBottom: '0.5rem',
                    flexShrink: 0,
                  }}>
                    {answeredPlayers.size} / {allPlayers.length} answered
                  </p>
                  <div style={{ flex: '1 1 0', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    {allPlayers.length === 0
                      ? <p style={{ color: '#888', fontSize: '0.8rem' }}>No players yet</p>
                      : allPlayers.map((p, i) => {
                          const entry = answeredPlayers.get(p)
                          const done = !!entry
                          const isDisconnected = disconnectedPlayers.has(p)
                          const rowBg = isDisconnected
                            ? 'rgba(0,0,0,0.12)'
                            : done
                              ? (questionEnded
                                ? (entry.correct ? 'rgba(38,137,12,0.25)' : 'rgba(226,27,60,0.2)')
                                : 'rgba(38,137,12,0.2)')
                              : 'transparent'
                          const icon = isDisconnected ? '📵'
                            : !done ? '○'
                            : (questionEnded ? (entry.correct ? '✅' : '❌') : '⏳')
                          return (
                            <div key={i} style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '0.25rem 0.4rem',
                              borderRadius: '6px',
                              background: rowBg,
                              fontSize: '0.82rem',
                              opacity: isDisconnected ? 0.45 : 1,
                              transition: 'background 0.2s ease, opacity 0.2s ease',
                            }}>
                              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {p}
                              </span>
                              <span style={{ marginLeft: '0.4rem', flexShrink: 0, fontSize: '0.9rem' }}>
                                {icon}
                              </span>
                            </div>
                          )
                        })
                    }
                  </div>
                </>
              })()}
            </div>
          </div>

          {/* 2×2 answer grid — full width, below sidebar region */}
          <div style={{
            flexShrink: 0,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '0.6rem',
            padding: '0.75rem 0 1rem',
          }}>
            {(currentQuestion.options || []).map((opt, i) => {
              const isCorrect = questionEnded && i === currentQuestion.correctIndex
              return (
                <div key={i} style={{
                  background: BG_COLOURS[i],
                  borderRadius: '12px',
                  padding: '1rem 1.2rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  minHeight: '96px',
                  border: isCorrect ? '3px solid #fff' : '3px solid transparent',
                  boxShadow: isCorrect ? '0 0 16px rgba(255,255,255,0.25)' : 'none',
                  opacity: questionEnded && !isCorrect ? 0.45 : 1,
                  transition: 'opacity 0.4s ease',
                }}>
                  <span style={{ flex: 1, fontWeight: 700, fontSize: '1.15rem', lineHeight: 1.3 }}>
                    {typeof opt === 'string' ? opt : opt.text}
                  </span>
                  {isCorrect && <span style={{ fontSize: '1.4rem', flexShrink: 0 }}>✓</span>}
                </div>
              )
            })}
          </div>
        </div>

      </div>
    )
  }

  // ── Leaderboard / ended phase ────────────────────────────────────────────

  if (phase === 'leaderboard' || phase === 'ended') {
    const isLastQ = currentQuestion && currentQuestion.totalQuestions &&
      (currentQuestion.questionIndex + 1 >= currentQuestion.totalQuestions)

    return (
      <div style={{
        minHeight: '100vh',
        background: 'linear-gradient(160deg, #1a1a2e 0%, #2d2d4e 100%)',
        display: 'flex',
        flexDirection: 'column',
      }}>
        {pinOverlay}
        {/* Header — title left, Next button top right to match question screen */}
        <div style={{ padding: '1rem 1.5rem 0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              onClick={returnToLobby}
              title="Back to lobby"
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: 'none',
                borderRadius: '20px',
                padding: '0.3rem 0.8rem',
                color: '#fff',
                fontSize: '0.8rem',
                cursor: 'pointer',
                opacity: 0.7,
              }}
            >
              ← Lobby
            </button>
            <button
              onClick={() => setShowPinOverlay(true)}
              title="Show PIN & QR code"
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: 'none',
                borderRadius: '20px',
                padding: '0.3rem 0.8rem',
                color: '#fff',
                fontSize: '0.8rem',
                cursor: 'pointer',
                opacity: 0.7,
              }}
            >
              📋 {gamePin}
            </button>
            <h1 style={{ fontSize: '2.2rem', fontWeight: 900, margin: 0 }}>
              {phase === 'ended' ? '🏆 Final Results' : '📊 Scores'}
            </h1>
          </div>
          {phase === 'leaderboard' ? (
            <button
              className="btn btn-primary"
              onClick={nextQuestion}
              style={{ fontSize: '0.95rem', padding: '0.5rem 1.3rem' }}
            >
              Next →
            </button>
          ) : (
            <button
              className="btn btn-secondary"
              onClick={() => { sessionStorage.removeItem(`homeQuizGamePin_${quizId}`); navigate('/') }}
              style={{ fontSize: '0.95rem', padding: '0.5rem 1.3rem' }}
            >
              Back to Home
            </button>
          )}
        </div>

        {/* Leaderboard list */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0 1.5rem 1rem' }}>
          {leaderboard.length === 0 ? (
            <p style={{ textAlign: 'center', color: '#aaa', marginTop: '2rem' }}>No scores yet.</p>
          ) : (
            <div style={{ maxWidth: '640px', margin: '0 auto' }}>
              {leaderboard.map((entry, i) => {
                const pointsVal  = entry.score ?? entry.points ?? 0
                const nameVal    = entry.name ?? entry.playerName ?? '?'
                const medalEmoji = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : null
                const rowBg = i === 0
                  ? 'rgba(255,215,0,0.12)'
                  : i === 1
                  ? 'rgba(192,192,192,0.09)'
                  : i === 2
                  ? 'rgba(205,127,50,0.09)'
                  : 'rgba(255,255,255,0.04)'
                const rowBorder = i < 3
                  ? `1px solid ${['rgba(255,215,0,0.35)', 'rgba(192,192,192,0.25)', 'rgba(205,127,50,0.25)'][i]}`
                  : '1px solid transparent'
                const ptsColor = i === 0 ? '#FFD700' : i === 1 ? '#C0C0C0' : i === 2 ? '#CD7F32' : '#864cbf'

                return (
                  <div key={i} style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1rem',
                    padding: '0.75rem 1rem',
                    borderRadius: '10px',
                    marginBottom: '0.4rem',
                    background: rowBg,
                    border: rowBorder,
                  }}>
                    <span style={{ fontSize: '1.4rem', fontWeight: 900, minWidth: '2.5rem', textAlign: 'center' }}>
                      {medalEmoji ?? `${i + 1}.`}
                    </span>
                    {entry.avatar && (
                      <span style={{ fontSize: '1.6rem', flexShrink: 0 }}>{entry.avatar}</span>
                    )}
                    <span style={{ flex: 1, fontWeight: i < 3 ? 700 : 400, fontSize: '1rem' }}>
                      {nameVal}
                    </span>
                    <span style={{ fontWeight: 900, fontSize: '1.1rem', color: ptsColor }}>
                      {pointsVal} pts
                    </span>
                  </div>
                )
              })}

              {/* ── Player connection status (leaderboard phase only) ── */}
              {phase === 'leaderboard' && players.length > 0 && (() => {
                const onlineCount = players.filter(p => !disconnectedPlayers.has(p)).length
                return (
                  <div style={{ marginTop: '1.5rem', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '1rem' }}>
                    <p style={{
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      color: 'rgba(255,255,255,0.45)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      marginBottom: '0.6rem',
                    }}>
                      Players online — {onlineCount} / {players.length}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                      {players.map((p, i) => {
                        const online = !disconnectedPlayers.has(p)
                        return (
                          <div key={i} style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.3rem 0.7rem',
                            borderRadius: '20px',
                            background: online
                              ? 'rgba(38,197,12,0.15)'
                              : 'rgba(255,255,255,0.06)',
                            border: `1px solid ${online ? 'rgba(38,197,12,0.4)' : 'rgba(255,255,255,0.1)'}`,
                            fontSize: '0.82rem',
                            fontWeight: 500,
                            color: online ? '#7effa0' : 'rgba(255,255,255,0.35)',
                            transition: 'all 0.3s ease',
                          }}>
                            <span style={{ fontSize: '0.55rem', lineHeight: 1 }}>
                              {online ? '●' : '○'}
                            </span>
                            {p}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}
            </div>
          )}
        </div>

      </div>
    )
  }

  return null
}
