import 'package:home_quiz/utils/socket_client.dart';
import 'package:mocktail/mocktail.dart';

/// Mocktail-based mock for use with [when] / [verify] when you only need to
/// assert that specific methods were called without caring about state.
class MockSocket extends Mock implements SocketClient {}

/// A synchronous fake socket that:
///  - captures handlers registered via [on]
///  - immediately invokes the 'connect' handler when [connect] is called, so
///    GameProvider's player_join emission fires synchronously in tests
///  - records every [emit] call for assertion
///  - exposes [serverEmit] so tests can push events as the server would
class FakeSocketClient extends Fake implements SocketClient {
  final _handlers = <String, Function>{};
  final _emitted = <MapEntry<String, dynamic>>[];

  @override
  void on(String event, Function handler) {
    _handlers[event] = handler;
  }

  /// Immediately calls the registered 'connect' handler (if any), simulating
  /// an instant successful connection — no network required.
  @override
  void connect() {
    _handlers['connect']?.call(null);
  }

  @override
  void emit(String event, [dynamic data]) {
    _emitted.add(MapEntry(event, data));
  }

  @override
  void disconnect() {
    _handlers.clear();
  }

  // ── Test helpers ─────────────────────────────────────────────────────────

  /// Simulate the server pushing [event] with [data] to this client.
  void serverEmit(String event, dynamic data) {
    _handlers[event]?.call(data);
  }

  /// True if [emit] was called with [event] at least once.
  bool didEmit(String event) => _emitted.any((e) => e.key == event);

  /// The [data] argument of the last [emit] call for [event], or null.
  dynamic emittedDataFor(String event) {
    final entry = _emitted.lastWhere(
      (e) => e.key == event,
      orElse: () => MapEntry(event, null),
    );
    return entry.value;
  }

  /// All emit calls in order.
  List<MapEntry<String, dynamic>> get allEmitted => List.unmodifiable(_emitted);
}
