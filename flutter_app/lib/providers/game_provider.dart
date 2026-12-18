import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../config.dart';
import '../utils/socket_client.dart';
import '../utils/real_socket_client.dart';

/// Creates the production socket.  Injecting a different factory in tests
/// avoids the need to connect to a real server.
typedef SocketClientFactory = SocketClient Function(
    String url, Map<String, dynamic> opts);

class GameProvider extends ChangeNotifier with WidgetsBindingObserver {
  // ── State ────────────────────────────────────────────────────────────────
  String phase = 'home'; // home | connecting | waiting | question | answered | result | leaderboard | ended
  String gamePin = '';
  String playerName = '';
  String selectedAvatar = '\uD83E\uDD81';
  String connectionError = '';
  Map<String, dynamic> currentQuestion = {};
  Map<String, dynamic> lastAnswerResult = {};
  int myPoints = 0;
  List<dynamic> leaderboard = [];

  // ── Internals ────────────────────────────────────────────────────────────
  SocketClient? _socket;
  final SocketClientFactory _socketFactory;

  GameProvider({SocketClientFactory? socketFactory})
      : _socketFactory = socketFactory ?? _defaultFactory {
    // Register for lifecycle events so we can reconnect when the app resumes
    // from background and the WebSocket has been closed by Android.
    WidgetsBinding.instance.addObserver(this);
  }

  static SocketClient _defaultFactory(String url, Map<String, dynamic> opts) {
    final socket = io.io(url, opts);
    return RealSocketClient(socket);
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────

  /// Called by Flutter when the app lifecycle state changes.
  /// On [AppLifecycleState.resumed] we force a reconnect if the WebSocket
  /// dropped while the app was in background (Android is aggressive about
  /// killing network connections for backgrounded apps).
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _reconnectIfNeeded();
    }
  }

  /// Re-opens the socket connection when we are in a game but the connection
  /// has dropped.  The existing 'connect' handler on the socket re-emits
  /// player_join automatically once the connection is established.
  void _reconnectIfNeeded() {
    if (_socket == null || phase == 'home') return;
    if (!_socket!.isConnected) {
      _socket!.connect();
    }
  }

  // ── Public API ───────────────────────────────────────────────────────────

  void setAvatar(String avatar) {
    selectedAvatar = avatar;
    notifyListeners();
  }

  void connect(String pin, String name, {String? serverUrl}) {
    // Disconnect any existing socket before creating a new one
    _socket?.disconnect();
    _socket = null;

    gamePin = pin;
    playerName = name;
    connectionError = '';
    phase = 'connecting'; // Show connecting spinner — only 'waiting' after backend confirms
    notifyListeners();

    final url = serverUrl ?? kServerUrl;
    _socket = _socketFactory(url, <String, dynamic>{
      'transports': ['websocket'],
      'autoConnect': false,
      // Disable socket.io auto-reconnect — we reconnect manually via
      // _reconnectIfNeeded() on foreground resume. Auto-reconnect would
      // re-emit player_join with the old game PIN after the game ends,
      // causing "Game already started" on the next session.
      'reconnection': false,
    });

    // Register all handlers before connecting so the 'connect' event (which
    // triggers player_join) always fires after the handlers are in place.
    _socket!.on('connect', (_) {
      _socket!.emit('player_join', {
        'gamePin': pin,
        'playerName': name,
        'playerAvatar': selectedAvatar,
      });
    });

    // Backend confirms the join — only now show "You're in!"
    _socket!.on('joined', (_) {
      phase = 'waiting';
      notifyListeners();
    });

    // Connection error — go back to home with a message
    _socket!.on('error', (data) {
      // Ignore errors arriving after game_ended — these are stale packets
      // from the ended game's connection closing, not errors for a new join
      if (phase == 'ended') return;
      final msg = (data is Map ? data['message'] : data?.toString()) ?? 'Connection failed';
      connectionError = msg;
      phase = 'home';
      _socket?.disconnect();
      _socket = null;
      notifyListeners();
    });

    _socket!.on('connect_error', (_) {
      if (phase == 'ended') return;
      connectionError = 'Could not connect to server';
      phase = 'home';
      _socket?.disconnect();
      _socket = null;
      notifyListeners();
    });

    _socket!.on('question', (data) {
      currentQuestion = Map<String, dynamic>.from(data as Map);
      phase = 'question';
      notifyListeners();
    });

    _socket!.on('answer_result', (data) {
      lastAnswerResult = Map<String, dynamic>.from(data as Map);
      final points = lastAnswerResult['points'] ?? 0;
      myPoints += (points as num).toInt();
      phase = 'result';
      notifyListeners();
    });

    _socket!.on('leaderboard', (data) {
      // Backend emits { leaderboard: [...] }
      final map = data as Map;
      leaderboard = List<dynamic>.from(map['leaderboard'] as List? ?? []);
      phase = 'leaderboard';
      notifyListeners();
    });

    _socket!.on('game_ended', (data) {
      // Capture final leaderboard from game_ended payload
      if (data is Map && data['leaderboard'] is List) {
        leaderboard = List<dynamic>.from(data['leaderboard'] as List);
      }
      phase = 'ended';
      notifyListeners();
      // Disconnect so auto-reconnect can't re-emit player_join to the ended game.
      // Error handlers now guard against phase == 'ended' so stale error events
      // from the closing connection won't bounce the user back to home.
      _socket?.disconnect();
      _socket = null;
    });

    // Connect last — the 'connect' handler above fires when the connection
    // is established (or immediately in test fakes).
    _socket!.connect();
  }

  void emitAnswer(int questionIndex, int optionIndex) {
    _socket?.emit('player_answer', {
      'gamePin': gamePin,
      'questionIndex': questionIndex,
      'optionIndex': optionIndex,
    });
  }

  void disconnect() {
    _socket?.disconnect();
    _socket = null;
    phase = 'home';
    gamePin = '';
    playerName = '';
    selectedAvatar = '\uD83E\uDD81';
    currentQuestion = {};
    lastAnswerResult = {};
    myPoints = 0;
    leaderboard = [];
    notifyListeners();
  }

  /// For unit tests only: simulate receiving a socket event without a real
  /// connection.  Calls the same state-mutation logic as the real handlers.
  @visibleForTesting
  void processSocketEvent(String event, dynamic data) {
    switch (event) {
      case 'question':
        currentQuestion = Map<String, dynamic>.from(data as Map);
        phase = 'question';
        notifyListeners();
        break;
      case 'answer_result':
        lastAnswerResult = Map<String, dynamic>.from(data as Map);
        final points = lastAnswerResult['points'] ?? 0;
        myPoints += (points as num).toInt();
        phase = 'result';
        notifyListeners();
        break;
      case 'leaderboard':
        final map = data as Map;
        leaderboard = List<dynamic>.from(map['leaderboard'] as List? ?? []);
        phase = 'leaderboard';
        notifyListeners();
        break;
      case 'game_ended':
        if (data is Map && data['leaderboard'] is List) {
          leaderboard = List<dynamic>.from(data['leaderboard'] as List);
        }
        phase = 'ended';
        notifyListeners();
        break;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _socket?.disconnect();
    super.dispose();
  }
}
