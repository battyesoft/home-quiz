import { useEffect, useRef, useState } from 'react'

const P_COLS = 6, P_ROWS = 5, P_TOTAL = P_COLS * P_ROWS

function PlayerProgressiveImage({ src, timeLimit, answered }) {
  const [revealedTiles, setRevealedTiles] = useState(new Set())
  const [tileOrder, setTileOrder] = useState([])
  const intervalRef = useRef(null)

  useEffect(() => {
    const indices = Array.from({ length: P_TOTAL }, (_, i) => i)
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]]
    }
    setTileOrder(indices)
    setRevealedTiles(new Set())
    clearInterval(intervalRef.current)
    const autoReveal = Math.floor(P_TOTAL * 0.9)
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
    if (answered) {
      clearInterval(intervalRef.current)
      setRevealedTiles(new Set(Array.from({ length: P_TOTAL }, (_, i) => i)))
    }
  }, [answered])

  return (
    <div style={{ position: 'relative', maxHeight: '150px', maxWidth: '100%', marginTop: '0.5rem', borderRadius: '8px', overflow: 'hidden', display: 'inline-block', width: '100%' }}>
      <img src={src} alt="" style={{ maxHeight: '150px', maxWidth: '100%', borderRadius: '8px', objectFit: 'contain', display: 'block', width: '100%' }} />
      {tileOrder.map(tileIdx => {
        if (revealedTiles.has(tileIdx)) return null
        const col = tileIdx % P_COLS
        const row = Math.floor(tileIdx / P_COLS)
        return (
          <div key={tileIdx} style={{
            position: 'absolute',
            left: `${col * (100 / P_COLS)}%`,
            top: `${row * (100 / P_ROWS)}%`,
            width: `${100 / P_COLS}%`,
            height: `${100 / P_ROWS}%`,
            background: '#1a1a2e',
            transition: 'opacity 0.3s ease',
          }} />
        )
      })}
    </div>
  )
}
import { useNavigate } from 'react-router-dom'
import { socket as _socketIo } from '../socket'
import { useCloudSocket } from '../hooks/useCloudSocket'

const USE_CLOUD    = import.meta.env.VITE_USE_CLOUD === 'true'
const CLOUD_SERVER = import.meta.env.VITE_CLOUD_SERVER_URL ?? 'http://localhost:8787'

const COLOURS = ['#e21b3c', '#1368ce', '#d89e00', '#26890c']
const ICONS   = ['▲', '◆', '●', '■']

// Simple SVG icons
const ShapeIcon = ({ index, size = 32 }) => {
  const colour = COLOURS[index]
  switch (index) {
    case 0: return <svg width={size} height={size} viewBox="0 0 32 32"><polygon points="16,4 30,28 2,28" fill={colour} /></svg>
    case 1: return <svg width={size} height={size} viewBox="0 0 32 32"><polygon points="16,2 30,16 16,30 2,16" fill={colour} /></svg>
    case 2: return <svg width={size} height={size} viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill={colour} /></svg>
    case 3: return <svg width={size} height={size} viewBox="0 0 32 32"><rect x="2" y="2" width="28" height="28" fill={colour} /></svg>
    default: return null
  }
}

export default function PlayerGame() {
  const navigate = useNavigate()
  const [phase, setPhase] = useState('waiting')   // waiting | question | answered | result | leaderboard | ended
  const [question, setQuestion] = useState(null)
  const [answerResult, setAnswerResult] = useState(null)
  const [leaderboard, setLeaderboard] = useState([])
  const [timeLeft, setTimeLeft] = useState(0)
  const timerRef = useRef(null)

  const gamePin    = sessionStorage.getItem('hq_pin')
  const playerName = sessionStorage.getItem('hq_name')
  const myAvatar   = sessionStorage.getItem('hq_avatar') || '\uD83E\uDD81'

  // Cloud socket (no-op when USE_CLOUD is false)
  const cloudSocket = useCloudSocket(USE_CLOUD ? gamePin : null, { serverUrl: CLOUD_SERVER })
  const socket      = USE_CLOUD ? cloudSocket : _socketIo

  // If arrived here directly (e.g. page refresh), re-emit join
  useEffect(() => {
    if (gamePin && playerName) {
      socket.emit('player_join', { gamePin, playerName })
    }
  }, [])

  // Re-emit player_join on every socket reconnect so room membership is
  // restored after a brief network drop or socket session expiry.
  // The backend handles the reconnect path gracefully (finds existing player
  // by name and updates socket_id); if the game is already active it silently
  // rejects the join via an error event which we don't need to surface here.
  useEffect(() => {
    const onReconnect = () => {
      if (gamePin && playerName) {
        socket.emit('player_join', { gamePin, playerName })
      }
    }
    socket.on('connect', onReconnect)
    return () => socket.off('connect', onReconnect)
  }, [gamePin, playerName])

  useEffect(() => {
    const onQuestion = (data) => {
      clearInterval(timerRef.current)
      setQuestion(data)
      setAnswerResult(null)
      // alreadyAnswered: player answered before or question has already ended
      const done = data.alreadyAnswered || data.questionEnded
      setPhase(done ? 'answered' : 'question')
      const tl = data.timeLimit ?? 20
      setTimeLeft(tl)
      if (!done && tl > 0) {
        timerRef.current = setInterval(() => {
          setTimeLeft(t => {
            if (t <= 1) { clearInterval(timerRef.current); return 0 }
            return t - 1
          })
        }, 1000)
      }
    }
    const onAnswerResult = (data) => {
      clearInterval(timerRef.current)
      setAnswerResult(data)
      setPhase('result')
    }
    const onLeaderboard = ({ leaderboard: lb }) => {
      setLeaderboard(lb || [])
      setPhase('leaderboard')
    }
    const onGameEnded = ({ leaderboard: lb }) => {
      clearInterval(timerRef.current)
      setLeaderboard(lb || [])
      setPhase('ended')
    }

    socket.on('question', onQuestion)
    socket.on('answer_result', onAnswerResult)
    socket.on('leaderboard', onLeaderboard)
    socket.on('game_ended', onGameEnded)

    return () => {
      socket.off('question', onQuestion)
      socket.off('answer_result', onAnswerResult)
      socket.off('leaderboard', onLeaderboard)
      socket.off('game_ended', onGameEnded)
      clearInterval(timerRef.current)
    }
  }, [])

  const submitAnswer = (optionIndex) => {
    if (phase !== 'question') return
    setPhase('answered')
    clearInterval(timerRef.current)
    socket.emit('player_answer', {
      gamePin,
      questionIndex: question.questionIndex,
      optionIndex,
    })
  }

  // ── Waiting ──
  if (phase === 'waiting') return (
    <div style={centreStyle}>
      <div className="card" style={{ textAlign: 'center', padding: '2.5rem', maxWidth: '380px' }}>
        <div style={{ fontSize: '4rem', marginBottom: '0.5rem' }}>{myAvatar}</div>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '0.5rem' }}>
          Welcome, {playerName || 'Player'}!
        </h2>
        <p style={{ color: '#aaa' }}>Waiting for the host to start the game…</p>
      </div>
    </div>
  )

  // ── Question ──
  if (phase === 'question' && question) {
    const timeLimit = question.timeLimit ?? 20
    const pct = (timeLeft / timeLimit) * 100
    return (
      <div style={{ background: '#1a1a2e', minHeight: '100vh', display: 'flex', flexDirection: 'column', padding: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
          <span style={{ fontWeight: 700, color: '#aaa', fontSize: '0.9rem' }}>Q{question.questionIndex + 1}</span>
          <span style={{ fontSize: '1.6rem', fontWeight: 900, color: timeLeft <= 5 ? '#e21b3c' : '#fff' }}>
            {timeLeft}
          </span>
        </div>
        <div className="timer-bar-wrap" style={{ marginBottom: '1rem' }}>
          <div className="timer-bar-fill" style={{ width: `${pct}%` }} />
        </div>

        <div style={{ background: '#2d2d4e', borderRadius: '12px', padding: '1rem', marginBottom: '1rem', textAlign: 'center' }}>
          <p style={{ fontSize: '1.3rem', fontWeight: 800 }}>{question.text}</p>
          {question.videoUrl ? (
            <>
              <video src={question.videoUrl} autoPlay loop controls muted={!!question.musicUrl}
                style={{ maxHeight: '150px', maxWidth: '100%', borderRadius: '8px', marginTop: '0.5rem' }} />
              {question.musicUrl && (
                <audio
                  key={question.musicUrl}
                  src={question.musicUrl}
                  autoPlay
                  loop
                  style={{ display: 'none' }}
                  onLoadedMetadata={e => {
                    if ((question.musicStartTime ?? 0) > 0) {
                      e.target.currentTime = question.musicStartTime
                    }
                  }}
                />
              )}
            </>
          ) : question.imageUrl ? (
            <>
              {question.progressiveReveal ? (
                <PlayerProgressiveImage
                  src={question.imageUrl}
                  timeLimit={question.timeLimit ?? 20}
                  answered={!!answered}
                />
              ) : (
                <img src={question.imageUrl} alt=""
                  style={{ maxHeight: '150px', maxWidth: '100%', borderRadius: '8px', marginTop: '0.5rem', objectFit: 'contain' }} />
              )}
              {question.musicUrl && (
                <audio
                  key={question.musicUrl}
                  src={question.musicUrl}
                  autoPlay
                  style={{ display: 'none' }}
                  onLoadedMetadata={e => {
                    if ((question.musicStartTime ?? 0) > 0) {
                      e.target.currentTime = question.musicStartTime
                    }
                  }}
                />
              )}
            </>
          ) : null}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.7rem', flex: 1 }}>
          {(question.options || []).map((opt, i) => (
            <button
              key={i}
              onClick={() => submitAnswer(i)}
              style={{
                background: COLOURS[i],
                border: 'none', borderRadius: '12px',
                color: '#fff', fontWeight: 800, fontSize: '1.2rem',
                padding: '1.2rem 0.5rem',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                gap: '0.5rem', cursor: 'pointer', minHeight: '110px',
                transition: 'transform 0.1s',
              }}
              onMouseDown={e => e.currentTarget.style.transform = 'scale(0.97)'}
              onMouseUp={e => e.currentTarget.style.transform = ''}
            >
              <ShapeIcon index={i} size={28} />
              <span>{typeof opt === 'string' ? opt : opt.text}</span>
            </button>
          ))}
        </div>
      </div>
    )
  }

  // ── Answered ──
  if (phase === 'answered') return (
    <div style={centreStyle}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '3.5rem', marginBottom: '1rem' }}>⏳</div>
        <p style={{ fontSize: '1.3rem', fontWeight: 700 }}>Answer submitted!</p>
        <p style={{ color: '#aaa', marginTop: '0.5rem' }}>Waiting for the results…</p>
      </div>
    </div>
  )

  // ── Result ──
  if (phase === 'result' && answerResult) {
    const correct = answerResult.correct
    return (
      <div style={centreStyle}>
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem', maxWidth: '380px' }}>
          <div style={{ fontSize: '5rem', marginBottom: '0.5rem' }}>{correct ? '✅' : '❌'}</div>
          <p style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '0.5rem' }}>
            {correct ? 'Correct!' : 'Wrong!'}
          </p>
          <p style={{ fontSize: '2rem', fontWeight: 900, color: '#864cbf', marginBottom: '0.3rem' }}>
            +{answerResult.points ?? 0} pts
          </p>
          <p style={{ color: '#aaa', fontSize: '0.9rem' }}>Total: {answerResult.totalPoints ?? 0} points</p>
          <p style={{ color: '#888', marginTop: '1rem', fontSize: '0.85rem' }}>Waiting for next question…</p>
        </div>
      </div>
    )
  }

  // ── Leaderboard ──
  if (phase === 'leaderboard') return (
    <div className="page" style={{ maxWidth: '500px' }}>
      <h1 className="page-title">📊 Leaderboard</h1>
      <div className="card">
        {leaderboard.map((entry, i) => {
          const isMe = (entry.name ?? entry.playerName) === playerName
          return (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', gap: '1rem',
              padding: '0.7rem',
              background: isMe ? '#864cbf33' : 'transparent',
              borderRadius: '8px',
              borderBottom: i < leaderboard.length - 1 ? '1px solid #3d3d6e' : 'none'
            }}>
              <span style={{ fontSize: '1.4rem', fontWeight: 900, minWidth: '2rem', textAlign: 'center' }}>
                {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`}
              </span>
              <span style={{ flex: 1, fontWeight: isMe ? 900 : 400 }}>
                {entry.avatar && <span style={{ marginRight: '0.4rem' }}>{entry.avatar}</span>}
                {entry.name ?? entry.playerName} {isMe && <span style={{ color: '#864cbf' }}>← you</span>}
              </span>
              <span style={{ fontWeight: 900, color: '#864cbf' }}>{entry.score ?? entry.points} pts</span>
            </div>
          )
        })}
      </div>
      <p style={{ color: '#aaa', marginTop: '1rem', textAlign: 'center' }}>Waiting for next question…</p>
    </div>
  )

  // ── Ended ──
  if (phase === 'ended') return (
    <div className="page" style={{ maxWidth: '500px', textAlign: 'center' }}>
      <h1 className="page-title">🏆 Game Over!</h1>
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        {leaderboard.map((entry, i) => {
          const isMe = (entry.name ?? entry.playerName) === playerName
          return (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', gap: '1rem',
              padding: '0.7rem',
              background: isMe ? '#864cbf33' : 'transparent',
              borderRadius: '8px',
              borderBottom: i < leaderboard.length - 1 ? '1px solid #3d3d6e' : 'none'
            }}>
              <span style={{ fontSize: '1.4rem', fontWeight: 900, minWidth: '2rem', textAlign: 'center' }}>
                {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`}
              </span>
              <span style={{ flex: 1, fontWeight: isMe ? 900 : 400 }}>
                {entry.avatar && <span style={{ marginRight: '0.4rem' }}>{entry.avatar}</span>}
                {entry.name ?? entry.playerName} {isMe && <span style={{ color: '#864cbf' }}>← you</span>}
              </span>
              <span style={{ fontWeight: 900, color: '#864cbf' }}>{entry.score ?? entry.points} pts</span>
            </div>
          )
        })}
      </div>
      <button className="btn btn-primary" onClick={() => navigate('/')}>Play Again</button>
    </div>
  )

  return null
}

const centreStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: '100vh',
  background: '#1a1a2e',
  padding: '1rem',
}
