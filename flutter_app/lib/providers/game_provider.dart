import 'package:flutter/foundation.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../config.dart';

class GameProvider extends ChangeNotifier {
  // State
  String phase = 'home'; // home | waiting | question | answered | result | leaderboard | ended
  String gamePin = '';
  String playerName = '';
  Map<String, dynamic> currentQuestion = {};
  Map<String, dynamic> lastAnswerResult = {};
  int myPoints = 0;
  List<dynamic> leaderboard = [];

  io.Socket? _socket;

  void connect(String pin, String name) {
    gamePin = pin;
    playerName = name;
    phase = 'waiting';
    notifyListeners();

    _socket = io.io(kServerUrl, <String, dynamic>{
      'transports': ['websocket'],
      'autoConnect': false,
    });

    _socket!.connect();

    _socket!.onConnect((_) {
      _socket!.emit('player_join', {'gamePin': pin, 'playerName': name});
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
    });
  }

  void emitAnswer(int questionIndex, int optionIndex) {
    _socket?.emit('player_answer', {
      'gamePin': gamePin,
      'questionIndex': questionIndex,
      'optionIndex': optionIndex,
    });
  }

  /// For unit tests only: simulate receiving a socket event without a real connection.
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

  void disconnect() {
    _socket?.disconnect();
    _socket = null;
    phase = 'home';
    gamePin = '';
    playerName = '';
    currentQuestion = {};
    lastAnswerResult = {};
    myPoints = 0;
    leaderboard = [];
    notifyListeners();
  }

  @override
  void dispose() {
    _socket?.disconnect();
    super.dispose();
  }
}
