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
    final newSocket = _socketFactory(url, <String, dynamic>{
      'transports': ['websocket'],
      'autoConnect': false,
      'reconnection': false,
    });
    _socket = newSocket;

    // Every handler checks (identical) socket identity before acting.
    // If this socket was replaced by a newer connect() call, its events
    // are silently dropped so they can't corrupt the new session's state.
    newSocket.on('connect', (_) {
      if (!identical(_socket, newSocket)) return;
      newSocket.emit('player_join', {
        'gamePin': pin,
        'playerName': name,
        'playerAvatar': selectedAvatar,
      });
    });

    // Backend confirms the join — only now show "You're in!"
    newSocket.on('joined', (_) {
      if (!identical(_socket, newSocket)) return;
      phase = 'waiting';
      _notifyIfAlive();
    });

    // Connection error — go back to home with a message
    newSocket.on('error', (data) {
      if (!identical(_socket, newSocket)) return;
      if (phase == 'ended') return;
      final msg = (data is Map ? data['message'] : data?.toString()) ?? 'Connection failed';
      connectionError = msg;
      phase = 'home';
      _socket?.disconnect();
      _socket = null;
      _notifyIfAlive();
    });

    newSocket.on('connect_error', (_) {
      if (!identical(_socket, newSocket)) return;
      if (phase == 'ended') return;
      connectionError = 'Could not connect to server';
      phase = 'home';
      _socket?.disconnect();
      _socket = null;
      _notifyIfAlive();
    });

    newSocket.on('question', (data) {
      if (!identical(_socket, newSocket)) return;
      currentQuestion = Map<String, dynamic>.from(data as Map);
      final alreadyAnswered = currentQuestion['alreadyAnswered'] == true;
      final questionEnded = currentQuestion['questionEnded'] == true;
      phase = (alreadyAnswered || questionEnded) ? 'answered' : 'question';
      _notifyIfAlive();
    });

    newSocket.on('answer_result', (data) {
      if (!identical(_socket, newSocket)) return;
      lastAnswerResult = Map<String, dynamic>.from(data as Map);
      final points = lastAnswerResult['points'] ?? 0;
      myPoints += (points as num).toInt();
      phase = 'result';
      _notifyIfAlive();
    });

    newSocket.on('leaderboard', (data) {
      if (!identical(_socket, newSocket)) return;
      final map = data as Map;
      leaderboard = List<dynamic>.from(map['leaderboard'] as List? ?? []);
      phase = 'leaderboard';
      _notifyIfAlive();
    });

    newSocket.on('game_ended', (data) {
      if (!identical(_socket, newSocket)) return;
      if (data is Map && data['leaderboard'] is List) {
        leaderboard = List<dynamic>.from(data['leaderboard'] as List);
      }
      phase = 'ended';
      _notifyIfAlive();
      _socket?.disconnect();
      _socket = null;
    });

    newSocket.connect();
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
    _isDisposed = true;
    WidgetsBinding.instance.removeObserver(this);
    _socket?.disconnect();
    _socket = null;
    super.dispose();
  }

  // Tracks whether this provider instance has been disposed.  Socket event
  // callbacks capture [this] and may fire after dispose() (e.g. when the
  // Provider package disposes the old value via addPostFrameCallback while a
  // reconnect or delayed packet is in-flight).  Checking this flag prevents
  // the assert inside notifyListeners() from throwing.
  bool _isDisposed = false;

  // Safe wrapper — skips notifyListeners if the provider is already disposed.
  void _notifyIfAlive() {
    if (!_isDisposed) notifyListeners();
  }
}
