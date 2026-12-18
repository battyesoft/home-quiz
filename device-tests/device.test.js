'use strict';
/**
 * Device integration tests for Home Quiz.
 *
 * Run locally (not in CI):
 *   cd device-tests && npm install && npm test
 *
 * Requirements:
 *   1. Docker running:   cd .. && ./start.sh
 *   2. Android device connected via USB (ADB)
 *   3. Latest app installed:
 *        cd ../flutter_app && flutter build apk --debug
 *        adb install -r build/app/outputs/flutter-apk/app-debug.apk
 *
 * Set ADB_DEVICE env var to target a specific device (optional):
 *   ADB_DEVICE=4A111FDJH001X2 npm test
 */

const {
  adb, getConnectedDevice, launchApp, joinGame, pressBack, killApp,
  sleep, createGame, getPlayers, getGameState,
  connectHostSocket, waitForEvent, runFullGame,
} = require('./helpers');

// ── Pre-flight checks ────────────────────────────────────────────────────────

beforeAll(async () => {
  const device = getConnectedDevice();
  if (!device) {
    throw new Error(
      'No Android device connected. Connect a device via USB and ensure USB debugging is on.'
    );
  }

  const health = await fetch('http://localhost:3001/health').then(r => r.json()).catch(() => null);
  if (!health || health.status !== 'ok') {
    throw new Error('Backend not running. Start it with: ./start.sh');
  }

  console.log(`Running against device: ${device}`);
});

// ── Scenario 1: Normal join ──────────────────────────────────────────────────

test('S1: player joins game and host sees them immediately', async () => {
  const { gamePin } = await createGame();
  const host = await connectHostSocket(gamePin);
  const playerJoined = waitForEvent(host, 'player_joined', 10000);

  launchApp();
  joinGame(gamePin, 'Alice');

  const event = await playerJoined;
  expect(event.players.some(p => p.name === 'Alice')).toBe(true);

  host.disconnect();
}, 20000);

// ── Scenario 2: Player presses Back from lobby ───────────────────────────────

test('S2: pressing Back from lobby removes player from host immediately', async () => {
  const { gamePin } = await createGame();
  const host = await connectHostSocket(gamePin);

  launchApp();
  joinGame(gamePin, 'Bob');
  await waitForEvent(host, 'player_joined', 10000);

  // Track the disconnect notification
  const leftEvent = waitForEvent(host, 'player_joined', 8000);
  pressBack(); // navigates back to home screen

  const left = await leftEvent;
  expect(left.players.filter(p => p.socket_id !== '')).toHaveLength(0);

  host.disconnect();
}, 25000);

// ── Scenario 3: Player kills app ─────────────────────────────────────────────

test('S3: killing the app removes player from host', async () => {
  const { gamePin } = await createGame();
  const host = await connectHostSocket(gamePin);

  launchApp();
  joinGame(gamePin, 'Charlie');
  await waitForEvent(host, 'player_joined', 10000);

  const leftEvent = waitForEvent(host, 'player_joined', 10000);
  killApp();

  const left = await leftEvent;
  expect(left.players.filter(p => p.socket_id !== '')).toHaveLength(0);

  host.disconnect();
}, 25000);

// ── Scenario 4: Full game → new game (regression: "Game already started") ───

test('S4: can join a new game immediately after the previous one ends', async () => {
  // Game 1
  const { gamePin: pin1 } = await createGame();
  launchApp();
  joinGame(pin1, 'Dave');
  sleep(5000);

  const players1 = await getPlayers(pin1);
  expect(players1.some(p => p.name === 'Dave')).toBe(true);

  // End game 1
  await runFullGame(pin1);
  sleep(3000); // let app process game_ended

  const game1 = await getGameState(pin1);
  expect(game1.state).toBe('ended');

  // Press back to home
  pressBack();
  pressBack();
  sleep(1000);

  // Game 2
  const { gamePin: pin2 } = await createGame();
  const host2 = await connectHostSocket(pin2);
  const p2Joined = waitForEvent(host2, 'player_joined', 15000);

  // Clear old PIN and join new game
  launchApp();
  joinGame(pin2, 'Dave');

  const event = await p2Joined;
  expect(event.players.some(p => p.name === 'Dave')).toBe(true);

  const players2 = await getPlayers(pin2);
  expect(players2.some(p => p.name === 'Dave' && p.socket_id !== '')).toBe(true);

  host2.disconnect();
}, 60000);

// ── Scenario 5: Multiple players, one disconnects ────────────────────────────

test('S5: two browser players join; one disconnects; host count drops to 1', async () => {
  // This reuses the browser-based Playwright scenario but confirms via API.
  // Browser players join via the web player UI at /play?pin=X.
  const { gamePin } = await createGame();
  const host = await connectHostSocket(gamePin);

  // Player 1 via device
  launchApp();
  joinGame(gamePin, 'Eve');
  const e1 = await waitForEvent(host, 'player_joined', 10000);
  expect(e1.players).toHaveLength(1);

  // Player 2 via socket.io client (simulating a second phone/browser)
  const { io } = require('socket.io-client');
  const p2 = require('socket.io-client').io('http://localhost:3001', { transports: ['polling'] });
  await new Promise(r => p2.on('connect', r));
  p2.emit('player_join', { gamePin, playerName: 'Frank', playerAvatar: '🐱' });
  const e2 = await waitForEvent(host, 'player_joined', 8000);
  expect(e2.players).toHaveLength(2);

  // Player 2 disconnects
  const leftEvent = waitForEvent(host, 'player_joined', 8000);
  p2.disconnect();

  const left = await leftEvent;
  const connected = left.players.filter(p => p.socket_id !== '');
  expect(connected).toHaveLength(1);
  expect(connected[0].name).toBe('Eve');

  host.disconnect();
}, 35000);

// ── Scenario 6: Host page refresh ────────────────────────────────────────────

test('S6: host refreshing the page still sees connected players', async () => {
  const { gamePin } = await createGame();
  const host = await connectHostSocket(gamePin);

  launchApp();
  joinGame(gamePin, 'Grace');
  await waitForEvent(host, 'player_joined', 10000);

  // Simulate host refresh: disconnect and reconnect
  host.disconnect();
  sleep(500);
  const host2 = await connectHostSocket(gamePin);

  // After reconnect, host should immediately get the player list
  const event = await waitForEvent(host2, 'player_joined', 5000);
  expect(event.players.some(p => p.name === 'Grace')).toBe(true);

  host2.disconnect();
}, 25000);

// ── Scenario 7: App backgrounded then foregrounded ───────────────────────────

test('S7: app backgrounded then foregrounded stays connected', async () => {
  const { gamePin } = await createGame();
  const host = await connectHostSocket(gamePin);

  launchApp();
  joinGame(gamePin, 'Henry');
  await waitForEvent(host, 'player_joined', 10000);

  // Send app to background (press Home)
  adb('shell input keyevent KEYCODE_HOME');
  sleep(5000);

  // Bring back to foreground
  adb('shell am start -n com.battyesoft.home_quiz/.MainActivity');
  sleep(3000);

  // Player should still be connected (or reconnected)
  const players = await getPlayers(gamePin);
  expect(players.some(p => p.name === 'Henry' && p.socket_id !== '')).toBe(true);

  host.disconnect();
}, 30000);
