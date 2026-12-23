import { socket } from '../socket'

/**
 * Returns the existing socket.io singleton.
 * This hook exists so components can import their socket via a consistent hook
 * API regardless of whether they're using the cloud or local backend.
 */
export function useSocket() {
  return socket
}
