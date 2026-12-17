import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { socket } from '../socket'

export default function JoinPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()

  const [pin, setPin] = useState(params.get('pin') || '')
  const [name, setName] = useState('')
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState(null)

  const join = () => {
    const trimPin = pin.trim()
    const trimName = name.trim()
    if (!trimPin) { setError('Enter the game PIN'); return }
    if (!trimName) { setError('Enter your name'); return }
    setJoining(true)
    setError(null)

    socket.emit('player_join', { gamePin: trimPin, playerName: trimName })

    // Listen for confirmation or error once
    const onJoined = () => {
      socket.off('joined', onJoined)
      socket.off('error', onErr)
      // Store identity for PlayerGame
      sessionStorage.setItem('hq_pin', trimPin)
      sessionStorage.setItem('hq_name', trimName)
      navigate('/play/game')
    }
    const onErr = ({ message }) => {
      socket.off('joined', onJoined)
      socket.off('error', onErr)
      setError(message || 'Could not join — check the PIN')
      setJoining(false)
    }

    socket.once('joined', onJoined)
    socket.once('error', onErr)

    // Fallback: if no response in 3s, assume success (backend may not emit 'joined')
    setTimeout(() => {
      socket.off('joined', onJoined)
      socket.off('error', onErr)
      if (joining) {
        sessionStorage.setItem('hq_pin', trimPin)
        sessionStorage.setItem('hq_name', trimName)
        navigate('/play/game')
      }
    }, 3000)
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: '#1a1a2e' }}>
      <div className="card" style={{ width: '100%', maxWidth: '380px', textAlign: 'center', padding: '2.5rem 2rem' }}>
        <h1 style={{ fontSize: '2rem', fontWeight: 900, marginBottom: '0.5rem' }}>🏠 Home Quiz</h1>
        <p style={{ color: '#aaa', marginBottom: '2rem' }}>Enter the PIN to join</p>

        {error && <p style={{ background: '#e21b3c22', border: '1px solid #e21b3c', borderRadius: '8px', padding: '0.6rem', marginBottom: '1rem', fontSize: '0.9rem' }}>{error}</p>}

        <div className="form-group">
          <label>Game PIN</label>
          <input
            className="input"
            value={pin}
            onChange={e => setPin(e.target.value)}
            placeholder="e.g. 123456"
            style={{ textAlign: 'center', fontSize: '1.8rem', fontWeight: 900, letterSpacing: '0.1em' }}
            onKeyDown={e => e.key === 'Enter' && join()}
          />
        </div>

        <div className="form-group">
          <label>Your Name</label>
          <input
            className="input"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Enter your name"
            style={{ textAlign: 'center', fontSize: '1.2rem' }}
            onKeyDown={e => e.key === 'Enter' && join()}
          />
        </div>

        <button
          className="btn btn-primary"
          style={{ width: '100%', fontSize: '1.1rem', padding: '0.8rem' }}
          onClick={join}
          disabled={joining}
        >
          {joining ? 'Joining…' : 'Join Game →'}
        </button>
      </div>
    </div>
  )
}
