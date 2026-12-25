import { useEffect, useRef } from 'react'

const DEFAULT_SERVER = import.meta.env.VITE_CLOUD_SERVER_URL ?? 'http://localhost:8787'

function toWsUrl(serverUrl, pin) {
  const base = serverUrl.replace(/^http(s?):\/\//, (_, s) => `ws${s}://`)
  return `${base}/games/${pin}/ws`
}

/**
 * React hook that wraps a native WebSocket with the same .on/.off/.emit API
 * as socket.io-client, translating event names to the Cloudflare DO protocol.
 *
 * @param {string|null} initPin     Game PIN to connect to on mount.
 *                                  Pass null for the player-join path where the
 *                                  PIN is supplied later via emit('player_join', …).
 * @param {object}      opts
 * @param {string}      opts.serverUrl  Cloud backend base URL
 *
 * @returns {{ emit, on, off, once, connected }}
 */
export function useCloudSocket(initPin = null, { serverUrl = DEFAULT_SERVER } = {}) {
  const wsRef        = useRef(null)  // current WebSocket instance
  const listenersRef = useRef({})    // { eventType: [callback, …] }
  const pendingRef   = useRef([])    // JSON strings queued before WS is OPEN
  const pinRef       = useRef(null)  // game PIN the current WS is bound to
  const connectRef   = useRef(null)  // latest connect() fn (updated every render)
  const socketRef    = useRef(null)  // stable socket-like object (created once)

  // sendOrQueue / dispatch are defined as regular functions; they close over
  // refs, not over render-scoped variables, so the first-render copies (captured
  // by socketRef.current) always see the latest WS / listener state.
  function sendOrQueue(msg) {
    const json = JSON.stringify(msg)
    const ws   = wsRef.current
    if (!ws) return
    if (ws.readyState === WebSocket.OPEN)        ws.send(json)
    else if (ws.readyState === WebSocket.CONNECTING) pendingRef.current.push(json)
    // CLOSING / CLOSED: drop (shouldn't happen in normal flow)
  }

  function dispatch(type, data) {
    const handlers = listenersRef.current[type]
    if (!handlers?.length) return
    // Slice so a handler that removes itself doesn't skip the next one
    handlers.slice().forEach(cb => { try { cb(data) } catch { /* ignore */ } })
  }

  // connect is re-assigned every render so it always captures the current serverUrl.
  // Stored in a ref so the socket object (created once) always calls the latest version.
  connectRef.current = (pin) => {
    // Skip if we already have a live connection to this exact pin
    if (
      pinRef.current === pin &&
      wsRef.current  != null &&
      wsRef.current.readyState !== WebSocket.CLOSED
    ) return

    wsRef.current?.close()
    pinRef.current     = pin
    pendingRef.current = []

    const ws = new WebSocket(toWsUrl(serverUrl, pin))
    wsRef.current = ws

    ws.addEventListener('open', () => {
      dispatch('connect', {})
      pendingRef.current.splice(0).forEach(m => ws.send(m))
    })
    ws.addEventListener('message', evt => {
      try {
        const data = JSON.parse(evt.data)
        dispatch(data.type, data)
      } catch { /* ignore malformed JSON */ }
    })
    ws.addEventListener('close', () => dispatch('disconnect', {}))
    ws.addEventListener('error', () => dispatch('connect_error', {}))
  }

  // Declarative connection: fires when initPin appears or serverUrl changes
  useEffect(() => {
    if (!initPin) return
    connectRef.current(initPin)
    return () => {
      wsRef.current?.close()
      wsRef.current  = null
      pinRef.current = null
    }
  }, [initPin, serverUrl])

  // Create the stable socket-like object exactly once
  if (!socketRef.current) {
    const socket = {
      emit(event, data = {}) {
        switch (event) {
          // Player joins: connect WS to the game then send the join message
          case 'player_join':
            connectRef.current(data.gamePin)
            sendOrQueue({ type: 'join', playerName: data.playerName, avatar: data.playerAvatar })
            break

          // Host join: connect WS to the game then initialise waiting state in the DO.
          case 'host_join':
            connectRef.current(data.gamePin)
            sendOrQueue({ type: 'host_init', quizId: data.quizId })
            break

          // Host starts the game; quizId is required by the DO
          case 'host_start_game':
            sendOrQueue({ type: 'host_start', quizId: data.quizId, shuffle: !!data.shuffle })
            break

          // Player submits an answer
          case 'player_answer':
            sendOrQueue({ type: 'answer', optionIndex: data.optionIndex })
            break

          // Host advances to next question
          case 'host_next_question':
            sendOrQueue({ type: 'next' })
            break

          default:
            sendOrQueue({ type: event, ...data })
        }
      },

      on(event, cb) {
        if (!listenersRef.current[event]) listenersRef.current[event] = []
        listenersRef.current[event].push(cb)
      },

      off(event, cb) {
        const arr = listenersRef.current[event]
        if (!arr) return
        listenersRef.current[event] = arr.filter(h => h !== cb)
      },

      once(event, cb) {
        const wrapper = (...args) => { cb(...args); socket.off(event, wrapper) }
        socket.on(event, wrapper)
      },

      get connected() {
        return wsRef.current?.readyState === WebSocket.OPEN
      },
    }
    socketRef.current = socket
  }

  return socketRef.current
}
