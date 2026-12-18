import 'package:flutter/foundation.dart' show kIsWeb;

/// Backend server URL.
/// - Web (browser): same-origin via nginx proxy
/// - Android WiFi: laptop's LAN IP via nginx (port 3000) — same path the browser uses
String get kServerUrl {
  if (kIsWeb) return '';
  // WiFi: connect through nginx (port 3000) which proxies socket.io to the backend.
  // This is the same path as the browser player and avoids direct Docker port access.
  return 'http://192.168.0.83:3000';
}
