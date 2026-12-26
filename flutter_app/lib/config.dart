import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/services.dart' show appFlavor;

const String _staging = 'https://home-quiz-staging.battyesoft.workers.dev';
const String _production = 'https://home-quiz.battyesoft.workers.dev';

/// The server for an Android flavor. Anything but `prod` uses staging.
String serverUrlForFlavor(String? flavor) =>
    flavor == 'prod' ? _production : _staging;

/// Backend server URL.
/// - Web (browser): same-origin via Cloudflare Worker static assets
/// - Android: cloud backend by default; override with --dart-define=SERVER_URL=...
/// - CI / Android Emulator: use --dart-define=SERVER_URL=http://10.0.2.2:3000
const String _definedUrl = String.fromEnvironment('SERVER_URL');

String get kServerUrl {
  if (kIsWeb) return '';
  if (_definedUrl.isNotEmpty) return _definedUrl;
  return serverUrlForFlavor(appFlavor);
}

