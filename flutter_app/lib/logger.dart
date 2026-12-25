import 'dart:convert';
import 'dart:async';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'config.dart';

const _kPendingKey = 'pending_log_events';

/// Lightweight remote logger.
/// Writes to a local SharedPreferences queue first so events survive a crash.
/// On each send (and on app start via flushPending), queued events are POSTed
/// to POST /api/events on the Worker. Fire-and-forget for the HTTP call;
/// the queue guarantees delivery on the next launch even after a hard crash.
class AppLogger {
  static Future<void> log({
    required String event,
    String level = 'info',
    String? gamePin,
    String? playerName,
    Map<String, dynamic>? data,
  }) async {
    final entry = {
      'source': 'flutter',
      'level': level,
      'event': event,
      if (gamePin != null) 'gamePin': gamePin,
      if (playerName != null) 'playerName': playerName,
      if (data != null) 'data': data,
      'ts': DateTime.now().toIso8601String(),
    };
    // Queue locally first so a crash doesn't lose the event
    await _enqueue(entry);
    // Best-effort immediate send (doesn't block UI)
    unawaited(_flushOne(entry));
  }

  static Future<void> error(String event, dynamic err, {
    String? gamePin,
    String? playerName,
    Map<String, dynamic>? data,
  }) => log(
    event: event,
    level: 'error',
    gamePin: gamePin,
    playerName: playerName,
    data: {...?data, 'error': err.toString()},
  );

  /// Call once at startup to send any events that were queued but not sent
  /// (e.g. because the app crashed before the HTTP call completed).
  static Future<void> flushPending() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getStringList(_kPendingKey) ?? [];
      if (raw.isEmpty) return;
      for (final item in raw) {
        try {
          await http.post(
            Uri.parse('$kServerUrl/api/events'),
            headers: {'Content-Type': 'application/json'},
            body: item,
          ).timeout(const Duration(seconds: 8));
        } catch (_) { /* skip failed individual events */ }
      }
      await prefs.remove(_kPendingKey);
    } catch (_) {}
  }

  static Future<void> _enqueue(Map<String, dynamic> entry) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final existing = prefs.getStringList(_kPendingKey) ?? [];
      existing.add(jsonEncode(entry));
      // Keep at most 100 entries to avoid unbounded growth
      final trimmed = existing.length > 100 ? existing.sublist(existing.length - 100) : existing;
      await prefs.setStringList(_kPendingKey, trimmed);
    } catch (_) {}
  }

  static Future<void> _flushOne(Map<String, dynamic> entry) async {
    try {
      await http.post(
        Uri.parse('$kServerUrl/api/events'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(entry),
      ).timeout(const Duration(seconds: 5));
      // Remove from queue on success
      final prefs = await SharedPreferences.getInstance();
      final existing = prefs.getStringList(_kPendingKey) ?? [];
      final encoded = jsonEncode(entry);
      existing.remove(encoded);
      await prefs.setStringList(_kPendingKey, existing);
    } catch (_) {}
  }
}
