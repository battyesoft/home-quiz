import 'package:flutter/foundation.dart' show kIsWeb;

/// Backend server URL.
/// - Web (browser): same-origin via nginx proxy
/// - Android WiFi: laptop's LAN IP via nginx (port 3000)
/// - CI / Android Emulator: use --dart-define=SERVER_URL=http://10.0.2.2:3000
const String _definedUrl = String.fromEnvironment('SERVER_URL');

String get kServerUrl {
  if (kIsWeb) return '';
  if (_definedUrl.isNotEmpty) return _definedUrl;
  // WiFi default: connects through nginx (port 3000) on the host laptop.
  return 'http://192.168.0.83:3000';
}
