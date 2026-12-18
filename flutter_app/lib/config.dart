import 'package:flutter/foundation.dart' show kIsWeb;

/// Backend server URL.
/// - Web (browser/CI): connects directly to localhost:3001
/// - Android via USB: uses adb reverse tcp:3001 tcp:3001, so localhost works too
/// - Android on WiFi: set to your laptop's LAN IP, e.g. http://192.168.1.100:3001
String get kServerUrl {
  if (kIsWeb) {
    // Browser can hit localhost:3001 directly (no adb needed)
    return 'http://localhost:3001';
  }
  // Android: works with adb reverse tcp:3001 tcp:3001 over USB
  return 'http://localhost:3001';
}
