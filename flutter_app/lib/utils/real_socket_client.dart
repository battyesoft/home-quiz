import 'package:socket_io_client/socket_io_client.dart' as io;
import 'socket_client.dart';

/// Production wrapper that delegates to a real socket.io-client Socket.
class RealSocketClient implements SocketClient {
  final io.Socket _socket;

  RealSocketClient(this._socket);

  @override
  void on(String event, Function handler) =>
      _socket.on(event, handler as dynamic Function(dynamic));

  @override
  void emit(String event, [dynamic data]) => _socket.emit(event, data);

  @override
  void connect() => _socket.connect();

  @override
  void disconnect() => _socket.disconnect();

  @override
  bool get isConnected => _socket.connected;
}
