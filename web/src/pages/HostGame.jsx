import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { socket } from '../socket'

const COLOURS = ['answer-red', 'answer-blue', 'answer-yellow', 'answer-green']
const ICONS   = ['▲', '◆', '●', '■']

export default function HostGame() {
  const { quizId } = useParams()
  const navigate = useNavigate()

  const [phase, setPhase] = useState('lobby')   // lobby | question | leaderboard | ended
  const [gamePin, setGamePin] = useState(null)
  const [players, setPlayers] = useState([])
  const [currentQuestion, setCurrentQuestion] = useState(null)
  const [answerCount, setAnswerCount] = useState(0)
  const [leaderboard, setLeaderboard] = useState([])
  const [timeLeft, setTimeLeft] = useState(0)
  const [error, setError] = useState(null)
  const timerRef = useRef(null)

  // Create game on mount
  useEffect(() => {
    fetch('/api/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quizId }),
    })
      .then(r => r.json())
      .then(data => {
        setGamePin(data.gamePin)
        socket.emit('host_join', { gamePin: data.gamePin })
      })
      .catch(() => setError('Failed to create game'))
  }, [quizId])

  // Socket listeners
  useEffect(() => {
    const onPlayerJoined = ({ players: pl, playerName }) => {
      if (pl) {
        setPlayers(pl)
      } else if (playerName) {
        setPlayers(prev => [...prev, { name: playerName }])
      }
    }
    const onQuestion = (data) => {
      setPhase('question')
      setCurrentQuestion(data)
      setAnswerCount(0)
      clearInterval(timerRef.current)
      setTimeLeft(data.timeLimit ?? 20)
      timerRef.current = setInterval(() => {
        setTimeLeft(t => {
          if (t <= 1) { clearInterval(timerRef.current); return 0 }
          return t - 1
        })
      }, 1000)
    }
    const onAnswerCount = ({ count }) => setAnswerCount(count)
    const onLeaderboard = ({ leaderboard: lb }) => {
      clearInterval(timerRef.current)
      setLeaderboard(lb || [])
      setPhase('leaderboard')
    }
    const onGameEnded = ({ leaderboard: lb }) => {
      clearInterval(timerRef.current)
      setLeaderboard(lb || [])
      setPhase('ended')
    }

    socket.on('player_joined', onPlayerJoined)
    socket.on('question', onQuestion)
    socket.on('answer_count', onAnswerCount)
    socket.on('leaderboard', onLeaderboard)
    socket.on('game_ended', onGameEnded)

    return () => {
      socket.off('player_joined', onPlayerJoined)
      socket.off('question', onQuestion)
      socket.off('answer_count', onAnswerCount)
      socket.off('leaderboard', onLeaderboard)
      socket.off('game_ended', onGameEnded)
      clearInterval(timerRef.current)
    }
  }, [])

  const startGame = () => socket.emit('host_start_game', { gamePin })
  const nextQuestion = () => socket.emit('host_next_question', { gamePin })
  const showLeaderboard = () => socket.emit('host_show_leaderboard', { gamePin })

  if (error) return (
    <div className="page">
      <div className="card" style={{ borderLeft: '4px solid #e21b3c' }}><p>{error}</p></div>
      <button className="btn btn-secondary" style={{ marginTop: '1rem' }} onClick={() => navigate('/')}>Home</button>
    </div>
  )

  if (!gamePin) return (
    <div className="page"><p style={{ color: '#aaa' }}>Creating game…</p></div>
  )

  if (phase === 'lobby') return (
    <div className="page" style={{ textAlign: 'center' }}>
      <h1 className="page-title">Game Lobby</h1>
      <div style={{ background: '#864cbf', borderRadius: '16px', padding: '1.5rem 2rem', display: 'inline-block', marginBottom: '1.5rem' }}>
        <p style={{ fontSize: '1rem', fontWeight: 600, opacity: 0.8 }}>Game PIN</p>
        <p style={{ fontSize: '4rem', fontWeight: 900, letterSpacing: '0.15em' }}>{gamePin}</p>
      </div>

      <div style={{ marginBottom: '1.5rem' }}>
        <QRCodeSVG
          value={`http://localhost:5173/play?pin=${gamePin}`}
          size={180}
          bgColor="#2d2d4e"
          fgColor="#fff"
          style={{ borderRadius: '12px', padding: '12px', background: '#2d2d4e' }}
        />
        <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: '#aaa' }}>
          Scan to join: http://localhost:5173/play?pin={gamePin}
        </p>
      </div>

      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <p style={{ fontWeight: 700, marginBottom: '0.8rem' }}>
          Players joined: {players.length}
        </p>
        {players.length === 0
          ? <p style={{ color: '#aaa' }}>Waiting for players…</p>
          : <ul style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: '0.4rem', justifyContent: 'center' }}>
              {players.map((p, i) => (
                <li key={i} style={{ background: '#864cbf', borderRadius: '20px', padding: '0.3rem 0.9rem', fontSize: '0.9rem' }}>
                  {p.avatar ? `${p.avatar} ${p.name}` : (p.name ?? p)}
                </li>
              ))}
            </ul>
        }
      </div>

      <button className="btn btn-success" style={{ fontSize: '1.2rem', padding: '0.8rem 2.5rem' }}
        onClick={startGame} disabled={players.length === 0}>
        Start Game →
      </button>
      {players.length === 0 && <p style={{ color: '#aaa', marginTop: '0.5rem', fontSize: '0.85rem' }}>Need at least one player to start</p>}
    </div>
  )

  if (phase === 'question' && currentQuestion) {
    const timeLimit = currentQuestion.timeLimit ?? 20
    const pct = (timeLeft / timeLimit) * 100
    return (
      <div className="page">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
          <span style={{ fontWeight: 700 }}>Q{currentQuestion.questionIndex + 1}</span>
          <span style={{ fontSize: '2rem', fontWeight: 900, color: timeLeft <= 5 ? '#e21b3c' : '#fff' }}>
            {timeLeft}s
          </span>
          <span style={{ color: '#aaa' }}>Answers: {answerCount}</span>
        </div>

        <div className="timer-bar-wrap">
          <div className="timer-bar-fill" style={{ width: `${pct}%` }} />
        </div>

        <div className="card" style={{ marginBottom: '1rem', textAlign: 'center' }}>
          <p style={{ fontSize: '1.6rem', fontWeight: 800 }}>{currentQuestion.text}</p>
          {currentQuestion.imageUrl && (
            <img src={currentQuestion.imageUrl} alt=""
              style={{ maxHeight: '200px', maxWidth: '100%', borderRadius: '8px', marginTop: '0.8rem', objectFit: 'contain' }} />
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', marginBottom: '1rem' }}>
          {(currentQuestion.options || []).map((opt, i) => {
            const isCorrect = i === currentQuestion.correctIndex
            return (
              <div key={i} className={`btn ${COLOURS[i]}`} style={{
                display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '1rem',
                borderRadius: '10px', fontSize: '1rem', fontWeight: 700,
                border: isCorrect ? '3px solid #fff' : '3px solid transparent',
                position: 'relative',
              }}>
                <span style={{ fontSize: '1.2rem' }}>{ICONS[i]}</span>
                <span style={{ flex: 1 }}>{typeof opt === 'string' ? opt : opt.text}</span>
                {isCorrect && <span style={{ fontSize: '1.4rem' }}>✓</span>}
              </div>
            )
          })}
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="btn btn-secondary" onClick={showLeaderboard}>Show Leaderboard</button>
          <button className="btn btn-primary" onClick={nextQuestion}>Next Question →</button>
        </div>
      </div>
    )
  }

  if (phase === 'leaderboard' || phase === 'ended') return (
    <div className="page">
      <h1 className="page-title">{phase === 'ended' ? '🏆 Final Results' : '📊 Leaderboard'}</h1>
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        {leaderboard.length === 0
          ? <p style={{ color: '#aaa' }}>No scores yet.</p>
          : leaderboard.map((entry, i) => (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', gap: '1rem',
              padding: '0.7rem', borderBottom: i < leaderboard.length - 1 ? '1px solid #3d3d6e' : 'none'
            }}>
              <span style={{ fontSize: '1.4rem', fontWeight: 900, minWidth: '2rem', textAlign: 'center' }}>
                {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`}
              </span>
              <span style={{ flex: 1, fontWeight: 700 }}>
                {entry.avatar && <span style={{ marginRight: '0.4rem' }}>{entry.avatar}</span>}
                {entry.name ?? entry.playerName}
              </span>
              <span style={{ fontWeight: 900, fontSize: '1.1rem', color: '#864cbf' }}>{entry.score ?? entry.points} pts</span>
            </div>
          ))
        }
      </div>
      {phase === 'leaderboard'
        ? <button className="btn btn-primary" onClick={nextQuestion}>Next Question →</button>
        : <button className="btn btn-secondary" onClick={() => navigate('/')}>Back to Home</button>
      }
    </div>
  )

  return null
}
