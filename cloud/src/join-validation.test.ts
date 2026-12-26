/// <reference types="@cloudflare/vitest-plugin/types" />
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

/** Join an unused PIN and resolve with the error message the DO sends back. */
async function joinError(playerName: string): Promise<string> {
  const stub = env.QUIZ_GAME.get(env.QUIZ_GAME.idFromName(crypto.randomUUID()));
  const response = await stub.fetch('https://home-quiz.test/ws', {
    headers: { Upgrade: 'websocket', Connection: 'Upgrade' },
  });
  const ws = response.webSocket!;
  ws.accept();
  const reply = new Promise<string>((resolve) => {
    ws.addEventListener('message', (event: MessageEvent) => {
      resolve((JSON.parse(event.data as string) as { message: string }).message);
    });
  });
  ws.send(JSON.stringify({ type: 'join', playerName }));
  return reply;
}

describe('player name validation', () => {
  it('rejects a blank name', async () => {
    expect(await joinError('   ')).toBe('Player name required');
  });

  it('rejects a name over 30 characters', async () => {
    expect(await joinError('a'.repeat(31))).toBe('Player name must be 30 characters or fewer');
  });

  it('accepts a 30 character name and moves on to the game lookup', async () => {
    expect(await joinError('a'.repeat(30))).toBe('Game not found');
  });
});
