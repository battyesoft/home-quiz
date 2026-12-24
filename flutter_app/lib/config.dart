import 'package:flutter/foundation.dart' show kIsWeb;

/// Backend server URL.
/// - Web (browser): same-origin via nginx proxy
/// - Android: cloud backend by default; override with --dart-define=SERVER_URL=...
/// - CI / Android Emulator: use --dart-define=SERVER_URL=http://10.0.2.2:3000
/// - Local home use: long-press the logo on the home screen to set a custom URL
const String _definedUrl = String.fromEnvironment('SERVER_URL');

String get kServerUrl {
  if (kIsWeb) return '';
  if (_definedUrl.isNotEmpty) return _definedUrl;
  // Default to the cloud backend so the app works without local setup.
  // For local home quiz nights: long-press the logo to set the LAN IP.
  return 'https://home-quiz.battyesoft.workers.dev';
}

/// Whether to use the Cloudflare Durable Objects backend instead of the
/// local socket.io backend.  Set at build time with --dart-define=USE_CLOUD=true.
const bool kUseCloud = bool.fromEnvironment('USE_CLOUD', defaultValue: false);

/// Base URL for the cloud (Cloudflare DO) backend.
/// Override at build time with --dart-define=CLOUD_SERVER_URL=https://...
const String _cloudServerUrl = String.fromEnvironment(
  'CLOUD_SERVER_URL',
  defaultValue: 'https://home-quiz.battyesoft.workers.dev',
);
const String kCloudServerUrl = _cloudServerUrl;
