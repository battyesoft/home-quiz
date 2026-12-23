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

/// Whether to use the Cloudflare Durable Objects backend instead of the
/// local socket.io backend.  Set at build time with --dart-define=USE_CLOUD=true.
const bool kUseCloud = bool.fromEnvironment('USE_CLOUD', defaultValue: false);

/// Base URL for the cloud (Cloudflare DO) backend.
/// Override at build time with --dart-define=CLOUD_SERVER_URL=https://...
const String _cloudServerUrl = String.fromEnvironment(
  'CLOUD_SERVER_URL',
  defaultValue: 'http://localhost:8787',
);
const String kCloudServerUrl = _cloudServerUrl;
