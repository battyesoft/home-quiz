import 'dart:async';
import 'dart:convert';

import 'package:flutter/widgets.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../logger.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

import '../config.dart';

/// Builds a WebSocket URL from an HTTP base URL and a game PIN.
///
/// http://host:port  ->  ws://host:port/games/{pin}/ws
/// https://host      ->  wss://host/games/{pin}/ws
String _toWsUrl(String serverUrl, String pin) {
  final scheme = serverUrl.startsWith('https') ? 'wss' : 'ws';
  final base = serverUrl
      .replaceFirst(RegExp(r'^https?://'), '$scheme://')
      .replaceAll(RegExp(r'/$'), '');
  return '$base/games/$pin/ws';
}

/// Game state provider that connects to the Cloudflare Durable Objects
/// backend over native WebSocket.
class GameProvider extends ChangeNotifier with WidgetsBindingObserver {
  // ── State ────────────────────────────────────────────────────────────────
  String phase = 'home'; // home | connecting | waiting | question | answered | result | leaderboard | ended
  String gamePin = '';
  String playerName = '';
  String selectedAvatar = '\u{1F981}'; // 🦁
  String connectionError = '';
  Map<String, dynamic> currentQuestion = {};
  Map<String, dynamic> lastAnswerResult = {};
  int myPoints = 0;
  List<dynamic> leaderboard = [];

  // ── Internals ────────────────────────────────────────────────────────────
  WebSocketChannel? _channel;
  StreamSubscription<dynamic>? _sub;
  bool _isDisposed = false;
  String _lastServerUrl = '';

  GameProvider() {
    WidgetsBinding.instance.addObserver(this);
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _reconnectIfNeeded();
    }
  }

  void _reconnectIfNeeded() {
    // A network drop sets phase to 'home', so don't bail on phase alone.
    // Only skip if there's no game to reconnect to.
    if (gamePin.isEmpty) return;
    // Reconnect if the channel was cleaned up (null) or its connection is closed.
    if (_channel == null || _channel!.closeCode != null) {
      final url = _lastServerUrl.isEmpty ? kServerUrl : _lastServerUrl;
      _connectWs(gamePin, playerName, selectedAvatar, serverUrl: url);
    }
  }

  // ── Public API ───────────────────────────────────────────────────────────

  void setAvatar(String avatar) {
    selectedAvatar = avatar;
    notifyListeners();
  }

  /// Connects to the backend for the given [pin] and [name].
  /// [serverUrl] defaults to [kServerUrl] from config.dart.
  void connect(String pin, String name, {String? serverUrl}) {
    disconnect();

    gamePin = pin;
    playerName = name;
    connectionError = '';
    phase = 'connecting';
    notifyListeners();

    _connectWs(pin, name, selectedAvatar, serverUrl: serverUrl ?? kServerUrl);
  }

  void _connectWs(String pin, String name, String avatar, {required String serverUrl}) {
    _lastServerUrl = serverUrl;
    final uri = Uri.parse(_toWsUrl(serverUrl, pin));

    WebSocketChannel channel;
    try {
      channel = WebSocketChannel.connect(uri);
    } catch (e) {
      connectionError = 'Could not connect to server';
      phase = 'home';
      AppLogger.error('ws_connect_failed', e, gamePin: pin, playerName: name);
      _notifyIfAlive();
      return;
    }

    _channel = channel;

    // Send join message once the connection is ready.
    // web_socket_channel surfaces connection errors on the stream, not via
    // connect(), so we send eagerly and handle errors from the stream.
    _send({'type': 'join', 'playerName': name, 'avatar': avatar});

    _sub = channel.stream.listen(
      (raw) {
        if (!identical(_channel, channel)) return;
        _handleMessage(raw as String);
      },
      onError: (Object err) {
        if (!identical(_channel, channel)) return;
        if (phase == 'ended') return;
        connectionError = 'Connection error';
        AppLogger.error('ws_error', err, gamePin: gamePin, playerName: playerName);
        Sentry.captureException(err, hint: Hint.withMap({'gamePin': gamePin, 'player': playerName}));
        phase = 'home';
        _cleanup();
        _notifyIfAlive();
      },
      onDone: () {
        if (!identical(_channel, channel)) return;
        if (phase != 'ended') {
          connectionError = 'Disconnected from server';
          AppLogger.log(event: 'ws_disconnected', level: 'warn',
              gamePin: gamePin, playerName: playerName);
          phase = 'home';
          _cleanup();
          _notifyIfAlive();
        }
      },
    );
  }

  void _handleMessage(String raw) {
    Map<String, dynamic> msg;
    try {
      msg = (jsonDecode(raw) as Map).cast<String, dynamic>();
    } catch (_) {
      return;
    }

    final type = msg['type'] as String? ?? '';

    switch (type) {
      case 'joined':
        phase = 'waiting';
        _notifyIfAlive();
        break;

      case 'error':
        if (phase == 'ended') return;
        final message = (msg['message'] as String?) ?? 'Connection failed';
        connectionError = message;
        AppLogger.log(
          event: 'server_error',
          level: 'error',
          gamePin: gamePin,
          playerName: playerName,
          data: {'message': message},
        );
        Sentry.captureMessage(
          'Flutter server error: $message',
          level: SentryLevel.error,
          hint: Hint.withMap({'gamePin': gamePin, 'player': playerName}),
        );
        phase = 'home';
        _cleanup();
        _notifyIfAlive();
        break;

      case 'question':
        currentQuestion = Map<String, dynamic>.from(msg);
        final alreadyAnswered = currentQuestion['alreadyAnswered'] == true;
        final questionEnded   = currentQuestion['questionEnded']   == true;
        phase = (alreadyAnswered || questionEnded) ? 'answered' : 'question';
        _notifyIfAlive();
        break;

      case 'answer_result':
        lastAnswerResult = Map<String, dynamic>.from(msg);
        final points = lastAnswerResult['points'] ?? 0;
        myPoints += (points as num).toInt();
        phase = 'result';
        _notifyIfAlive();
        break;

      case 'leaderboard':
        final lb = msg['leaderboard'];
        leaderboard = lb is List ? List<dynamic>.from(lb) : [];
        phase = 'leaderboard';
        _notifyIfAlive();
        break;

      case 'game_ended':
        final lb = msg['leaderboard'];
        if (lb is List) leaderboard = List<dynamic>.from(lb);
        phase = 'ended';
        _notifyIfAlive();
        _cleanup();
        break;

      // Host-only events that the player client can safely ignore
      case 'player_joined':
      case 'player_answered':
      case 'player_disconnected':
      case 'player_reconnected':
        break;

      default:
        break;
    }
  }

  /// Sends a player answer for the current question.
  void emitAnswer(int questionIndex, int optionIndex) {
    _send({'type': 'answer', 'optionIndex': optionIndex});
  }

  void disconnect() {
    _cleanup();
    phase = 'home';
    gamePin = '';
    playerName = '';
    selectedAvatar = '\u{1F981}';
    currentQuestion = {};
    lastAnswerResult = {};
    myPoints = 0;
    leaderboard = [];
    notifyListeners();
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  void _send(Map<String, dynamic> msg) {
    try {
      _channel?.sink.add(jsonEncode(msg));
    } catch (_) { /* connection may not be open yet or already closed */ }
  }

  void _cleanup() {
    _sub?.cancel();
    _sub = null;
    _channel?.sink.close();
    _channel = null;
  }

  @override
  void dispose() {
    _isDisposed = true;
    WidgetsBinding.instance.removeObserver(this);
    _cleanup();
    super.dispose();
  }

  void _notifyIfAlive() {
    if (!_isDisposed) notifyListeners();
  }
}
