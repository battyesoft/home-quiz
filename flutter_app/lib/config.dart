import 'package:flutter/foundation.dart' show kIsWeb;

/// Backend server URL.
/// - Web (browser): same-origin via nginx proxy
/// - Android WiFi: laptop's LAN IP
/// - Android USB: use adb reverse tcp:3001 tcp:3001, then localhost works too
String get kServerUrl {
  if (kIsWeb) return '';
  // WiFi: laptop's LAN IP — change if your network IP changes
  return 'http://192.168.0.83:3001';
}
