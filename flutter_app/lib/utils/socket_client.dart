/// Thin interface over socket.io-client's Socket that GameProvider depends on.
///
/// Having this interface means tests can inject a [FakeSocketClient] without
/// needing to mock the concrete io.Socket class (whose helper methods are
/// extension methods and therefore not mockable via implements).
abstract class SocketClient {
  /// Register a handler for server-emitted [event].
  void on(String event, Function handler);

  /// Emit [event] to the server.
  void emit(String event, [dynamic data]);

  /// Open the connection.
  void connect();

  /// Close the connection.
  void disconnect();

  /// True when the socket has an active connection to the server.
  bool get isConnected;
}
