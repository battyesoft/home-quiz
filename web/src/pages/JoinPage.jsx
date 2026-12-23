import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { socket as _socketIo } from '../socket'
import { useCloudSocket } from '../hooks/useCloudSocket'

const USE_CLOUD    = import.meta.env.VITE_USE_CLOUD === 'true'
const CLOUD_SERVER = import.meta.env.VITE_CLOUD_SERVER_URL ?? 'http://localhost:8787'

const AVATARS = [
  '\uD83E\uDD81', // lion
  '\uD83D\uDC2F', // tiger
  '\uD83E\uDD8A', // fox
  '\uD83D\uDC38', // frog
  '\uD83D\uDC27', // penguin
  '\uD83E\uDD8B', // butterfly
  '\uD83E\uDD84', // unicorn
  '\uD83D\uDC3A', // wolf
  '\uD83D\uDC28', // koala
  '\uD83E\uDD9D', // raccoon
  '\uD83D\uDC19', // octopus
  '\uD83E\uDD80', // crab
  '\uD83D\uDC2C', // dolphin
  '\uD83E\uDD85', // eagle
  '\uD83D\uDC32', // dragon
  '\uD83E\uDD9A', // peacock
  '\uD83E\uDD9C', // parrot
  '\uD83D\uDC1D', // bee
  '\uD83D\uDC33', // whale
  '\uD83E\uDD2D', // star-struck
]

export default function JoinPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()

  const [pin, setPin] = useState(params.get('pin') || '')
  const [name, setName] = useState('')
  const [selectedAvatar, setSelectedAvatar] = useState(AVATARS[0])
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState(null)

  // Cloud socket connects imperatively when emit('player_join', …) is called
  const cloudSocket = useCloudSocket(null, { serverUrl: CLOUD_SERVER })
  const socket      = USE_CLOUD ? cloudSocket : _socketIo

  const join = () => {
    const trimPin = pin.trim()
    const trimName = name.trim()
    if (!trimPin) { setError('Enter the game PIN'); return }
    if (!trimName) { setError('Enter your name'); return }
    setJoining(true)
    setError(null)

    socket.emit('player_join', { gamePin: trimPin, playerName: trimName, playerAvatar: selectedAvatar })

    // Listen for confirmation or error once
    const onJoined = () => {
      socket.off('joined', onJoined)
      socket.off('error', onErr)
      // Store identity for PlayerGame
      sessionStorage.setItem('hq_pin', trimPin)
      sessionStorage.setItem('hq_name', trimName)
      sessionStorage.setItem('hq_avatar', selectedAvatar)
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
      sessionStorage.setItem('hq_pin', trimPin)
      sessionStorage.setItem('hq_name', trimName)
      sessionStorage.setItem('hq_avatar', selectedAvatar)
      navigate('/play/game')
    }, 3000)
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: '#1a1a2e' }}>
      <div className="card" style={{ width: '100%', maxWidth: '420px', textAlign: 'center', padding: '2.5rem 2rem' }}>
        <h1 style={{ fontSize: '2rem', fontWeight: 900, marginBottom: '0.5rem' }}>🏠 Home Quiz</h1>
        <p style={{ color: '#aaa', marginBottom: '2rem' }}>Choose your avatar, then enter the PIN</p>

        {error && <p style={{ background: '#e21b3c22', border: '1px solid #e21b3c', borderRadius: '8px', padding: '0.6rem', marginBottom: '1rem', fontSize: '0.9rem' }}>{error}</p>}

        {/* Avatar picker */}
        <div style={{ marginBottom: '1.5rem' }}>
          <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.6rem', fontSize: '0.95rem' }}>
            Your Avatar
          </label>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            gap: '8px',
          }}>
            {AVATARS.map((emoji, i) => (
              <button
                key={i}
                onClick={() => setSelectedAvatar(emoji)}
                style={{
                  width: '52px',
                  height: '52px',
                  fontSize: '1.6rem',
                  background: '#2d2d4e',
                  border: selectedAvatar === emoji ? '3px solid #1368ce' : '3px solid transparent',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'border-color 0.1s, transform 0.1s',
                  transform: selectedAvatar === emoji ? 'scale(1.08)' : 'scale(1)',
                  boxShadow: selectedAvatar === emoji ? '0 0 0 2px #1368ce44' : 'none',
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
          <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: '#aaa' }}>
            Selected: <span style={{ fontSize: '1.4rem' }}>{selectedAvatar}</span>
          </p>
        </div>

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
