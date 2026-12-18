'use strict';
/**
 * Shared helpers for device integration tests.
 *
 * Requirements:
 *   - Docker running: ./start.sh (backend :3001, web :3000)
 *   - Android device connected via USB (ADB)
 *   - App installed: flutter build apk --debug && adb install -r app-debug.apk
 */

const { execSync, spawnSync } = require('child_process');
const { io } = require('socket.io-client');

const BACKEND = process.env.CI
  ? 'http://localhost:3001'       // in CI, tests run on the same host as Docker
  : 'http://localhost:3001';      // locally, same
const ADB_BIN = process.env.ANDROID_HOME
  // CI (GitHub Actions) sets ANDROID_HOME to the SDK root
  ? `${process.env.ANDROID_HOME}/platform-tools/adb`
  // Local macOS dev path
  : `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`;

const ADB = process.env.ADB_DEVICE
  ? `${ADB_BIN} -s ${process.env.ADB_DEVICE}`
  : ADB_BIN;

// ── ADB helpers ─────────────────────────────────────────────────────────────

function adb(cmd) {
  try {
    return execSync(`${ADB} ${cmd}`, { encoding: 'utf8', timeout: 15000 }).trim();
  } catch (e) {
    return '';
  }
}

function getConnectedDevice() {
  const output = execSync(`${ADB_BIN} devices`, { encoding: 'utf8' });
  const lines = output.split('\n').filter(l => l.includes('\tdevice'));
  return lines.length > 0 ? lines[0].split('\t')[0].trim() : null;
}

function launchApp() {
  adb('shell am force-stop com.battyesoft.home_quiz');
  adb('shell am start -n com.battyesoft.home_quiz/.MainActivity');
  sleep(5000); // give the Flutter app time to load past splash screen in CI
}

function tapJoin(nameY, pinY, joinY) {
  // Fill name
  adb(`shell input tap 540 ${nameY}`);
  sleep(400);
  // Type name, TAB to PIN, type PIN, dismiss keyboard, tap Join
}

function getFieldPositions() {
  adb('shell uiautomator dump /sdcard/ui_device_test.xml');
  const xml = adb('shell cat /sdcard/ui_device_test.xml');
  const fields = [];
  const re = /class="android\.widget\.EditText"[^/]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const cy = (parseInt(m[2]) + parseInt(m[4])) / 2;
    fields.push(cy);
  }
  const joinRe = /content-desc="Join Game"[^/]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/;
  const jm = joinRe.exec(xml);
  const joinY = jm ? (parseInt(jm[2]) + parseInt(jm[4])) / 2 : 2199;
  return { nameY: fields[0] || 1736, pinY: fields[1] || 1935, joinY };
}

function joinGame(pin, name = 'TestPlayer') {
  const { nameY, pinY, joinY } = getFieldPositions();
  adb(`shell input tap 540 ${Math.round(nameY)}`);
  sleep(400);
  adb(`shell input text "${name}"`);
  sleep(300);
  adb('shell input keyevent KEYCODE_TAB');
  sleep(400);
  adb(`shell input text "${pin}"`);
  sleep(300);
  adb('shell input keyevent KEYCODE_BACK');
  sleep(400);
  adb(`shell input tap 540 ${Math.round(joinY)}`);
}

function pressBack() {
  adb('shell input keyevent KEYCODE_BACK');
  sleep(1000);
}

function killApp() {
  adb('shell am force-stop com.battyesoft.home_quiz');
  sleep(2000);
}

function getCurrentScreen() {
  adb('shell uiautomator dump /sdcard/ui_screen.xml');
  return adb('shell cat /sdcard/ui_screen.xml');
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// ── Backend helpers ──────────────────────────────────────────────────────────

async function createGame(quizId = 1) {
  const r = await fetch(`${BACKEND}/api/games`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ quizId }),
  });
  return r.json();
}

async function getPlayers(gamePin) {
  const r = await fetch(`${BACKEND}/api/games/${gamePin}`);
  const data = await r.json();
  return data.players || [];
}

async function getGameState(gamePin) {
  const r = await fetch(`${BACKEND}/api/games/${gamePin}`);
  return r.json();
}

function connectHostSocket(gamePin) {
  return new Promise((resolve) => {
    const host = io(BACKEND, { transports: ['polling'] });
    host.on('connect', () => {
      host.emit('host_join', { gamePin });
    });
    host.on('host_joined', () => resolve(host));
  });
}

function waitForEvent(socket, event, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (data) => { clearTimeout(t); resolve(data); });
  });
}

async function runFullGame(gamePin) {
  const host = await connectHostSocket(gamePin);
  host.emit('host_start_game', { gamePin });

  let ended = false;
  while (!ended) {
    const q = await waitForEvent(host, 'question', 15000).catch(() => null);
    if (!q) break;
    // Advance: show leaderboard then next question (or end)
    host.emit('host_next_question', { gamePin });
    const lb = await waitForEvent(host, 'leaderboard', 5000).catch(() => null);
    if (!lb) break;
    const nextOrEnd = await Promise.race([
      waitForEvent(host, 'question', 3000).then(d => ({ type: 'question', data: d })),
      waitForEvent(host, 'game_ended', 3000).then(d => ({ type: 'ended', data: d })),
    ]).catch(() => ({ type: 'timeout' }));

    host.emit('host_next_question', { gamePin });

    if (nextOrEnd.type === 'ended' || nextOrEnd.type === 'timeout') {
      // Try one more press in case we're on leaderboard
      await new Promise(r => setTimeout(r, 600));
      ended = true;
    }
  }

  // Final end attempt
  const gameEnd = waitForEvent(host, 'game_ended', 5000).catch(() => null);
  host.emit('host_next_question', { gamePin });
  await gameEnd;
  host.disconnect();
}

module.exports = {
  adb, getConnectedDevice, launchApp, joinGame, pressBack, killApp,
  getCurrentScreen, sleep, createGame, getPlayers, getGameState,
  connectHostSocket, waitForEvent, runFullGame, BACKEND,
};
