import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../config.dart';
import '../providers/game_provider.dart';
import '../theme/kahoot_theme.dart';
import '../widgets/bubble_background.dart';
import 'waiting_screen.dart';

const List<String> kAvatars = [
  '\uD83E\uDD81', // lion
  '\uD83D\uDC2F', // tiger
  '\uD83E\uDD8A', // fox
  '\uD83D\uDC38', // frog
  '\uD83D\uDC27', // penguin
  '\uD83E\uDD8B', // butterfly
  '\uD83E\uDD84', // unicorn
  '\uD83D\uDC3A', // wolf
  '\uD83D\uDC28', // koala
  '\uD83E\uDD9D', // raccoon
  '\uD83D\uDC19', // octopus
  '\uD83E\uDD80', // crab
  '\uD83D\uDC2C', // dolphin
  '\uD83E\uDD85', // eagle
  '\uD83D\uDC32', // dragon
  '\uD83E\uDD9A', // peacock
  '\uD83E\uDD9C', // parrot
  '\uD83D\uDC1D', // bee
  '\uD83D\uDC33', // whale
  '\uD83E\uDD2D', // star-struck
];

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _nameController = TextEditingController();
  final _pinController = TextEditingController();
  String? _scannedServerUrl;
  String _version = '';

  @override
  void initState() {
    super.initState();
    _loadSavedName();
    _loadVersion();
    _loadSavedServerUrl();
  }

  Future<void> _loadSavedServerUrl() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString('server_url') ?? '';
    if (saved.isNotEmpty && mounted) {
      setState(() => _scannedServerUrl = saved);
    }
  }

  Future<void> _showServerUrlDialog() async {
    final controller = TextEditingController(text: _scannedServerUrl ?? '');
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Server URL'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(
            hintText: 'e.g. http://192.168.0.240:3000',
            labelText: 'Server URL',
          ),
          keyboardType: TextInputType.url,
          autocorrect: false,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, ''),
            child: const Text('Clear (use default)'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, controller.text.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (result != null && mounted) {
      final prefs = await SharedPreferences.getInstance();
      if (result.isEmpty) {
        await prefs.remove('server_url');
        setState(() => _scannedServerUrl = null);
      } else {
        await prefs.setString('server_url', result);
        setState(() => _scannedServerUrl = result);
      }
    }
  }

  Future<void> _loadVersion() async {
    final info = await PackageInfo.fromPlatform();
    if (mounted) {
      setState(() => _version = 'v${info.version} (${info.buildNumber})');
    }
  }

  Future<void> _loadSavedName() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString('player_name') ?? '';
    if (saved.isNotEmpty && mounted) {
      setState(() => _nameController.text = saved);
    }
  }

  Future<void> _saveName(String name) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('player_name', name);
  }

  @override
  void dispose() {
    _nameController.dispose();
    _pinController.dispose();
    super.dispose();
  }

  Future<void> _scanQR() async {
    final result = await Navigator.push<String>(
      context,
      MaterialPageRoute(builder: (_) => const _QRScannerScreen()),
    );
    if (result != null && mounted) {
      final uri = Uri.tryParse(result);
      final pin = uri?.queryParameters['pin'] ?? result;
      // Extract the full base URL from the QR code (works for cloud URLs like wss://home-quiz-staging...)
      if (uri != null && uri.host.isNotEmpty) {
        setState(() {
          _pinController.text = pin;
          final port = uri.hasPort && uri.port != 443 && uri.port != 80 ? ':${uri.port}' : '';
          _scannedServerUrl = '${uri.scheme}://${uri.host}$port';
        });
      } else {
        setState(() => _pinController.text = pin);
      }

    }
  }

  void _joinGame() {
    final name = _nameController.text.trim();
    final pin = _pinController.text.trim();
    if (name.isEmpty || pin.isEmpty) {
      ScaffoldMessenger.of(context)
        ..clearSnackBars()
        ..showSnackBar(
          const SnackBar(content: Text('Please enter your name and a game PIN.')),
        );
      return;
    }
    final provider = context.read<GameProvider>();
    provider.connect(pin, name, serverUrl: _scannedServerUrl);
    _saveName(name);
    Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => const WaitingScreen()),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: BubbleBackground(
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 24),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  // Logo — long-press to set a custom server URL
                  GestureDetector(
                    onLongPress: _showServerUrlDialog,
                    child: Container(
                      padding: const EdgeInsets.all(18),
                      decoration: const BoxDecoration(
                        color: KahootColors.primaryBlue,
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(Icons.quiz, size: 52, color: Colors.white),
                    ),
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'Home Quiz',
                    style: TextStyle(
                      fontSize: 42,
                      fontWeight: FontWeight.w900,
                      color: KahootColors.textDark,
                      letterSpacing: 0.5,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Join the game!',
                    style: TextStyle(
                      fontSize: 16,
                      color: KahootColors.textDark.withValues(alpha: 0.6),
                    ),
                  ),
                  if (kServerUrl.contains('staging')) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.orange.shade700,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: const Text(
                        'STAGING',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 11,
                          fontWeight: FontWeight.bold,
                          letterSpacing: 1.5,
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 40),
                  // Avatar picker
                  _AvatarPicker(
                    avatars: kAvatars,
                    selected: context.watch<GameProvider>().selectedAvatar,
                    onSelect: (a) => context.read<GameProvider>().setAvatar(a),
                  ),
                  const SizedBox(height: 20),
                  // Nickname field
                  _RoundedField(
                    controller: _nameController,
                    hint: 'Your nickname',
                    icon: Icons.person_outline,
                    fieldKey: const Key('home-name-field'),
                  ),
                  const SizedBox(height: 12),
                  // PIN field (larger font)
                  _RoundedField(
                    controller: _pinController,
                    hint: 'Game PIN',
                    icon: Icons.tag,
                    keyboardType: TextInputType.number,
                    fontSize: 26,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 4,
                    fieldKey: const Key('home-pin-field'),
                  ),
                  const SizedBox(height: 24),
                  // Scan QR Code button (white bg, blue text)
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      key: const Key('home-scan-button'),
                      onPressed: _scanQR,
                      icon: const Icon(
                        Icons.qr_code_scanner,
                        color: KahootColors.primaryBlue,
                      ),
                      label: const Text(
                        'Scan QR Code',
                        style: TextStyle(
                          color: KahootColors.primaryBlue,
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      style: OutlinedButton.styleFrom(
                        backgroundColor: Colors.white,
                        side: const BorderSide(
                          color: KahootColors.primaryBlue,
                          width: 2,
                        ),
                        padding: const EdgeInsets.symmetric(vertical: 16),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  // Join Game button (blue bg, white text)
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      key: const Key('home-join-button'),
                      onPressed: _joinGame,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: KahootColors.primaryBlue,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 18),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        elevation: 2,
                      ),
                      child: const Text(
                        'Join Game',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  // Version label + custom server indicator
                  if (_version.isNotEmpty)
                    GestureDetector(
                      onTap: _scannedServerUrl != null ? _showServerUrlDialog : null,
                      child: Text(
                        _scannedServerUrl != null
                            ? '$_version  •  $_scannedServerUrl'
                            : _version,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 12,
                          color: _scannedServerUrl != null
                              ? KahootColors.primaryBlue.withValues(alpha: 0.8)
                              : KahootColors.textDark.withValues(alpha: 0.35),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Avatar picker grid — 4 columns, emoji in rounded squares.
class _AvatarPicker extends StatelessWidget {
  final List<String> avatars;
  final String selected;
  final ValueChanged<String> onSelect;

  const _AvatarPicker({
    required this.avatars,
    required this.selected,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'Choose your avatar',
          style: TextStyle(
            fontWeight: FontWeight.bold,
            fontSize: 14,
            color: KahootColors.textDark,
          ),
        ),
        const SizedBox(height: 10),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 5,
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 1,
          ),
          itemCount: avatars.length,
          itemBuilder: (context, i) {
            final emoji = avatars[i];
            final isSelected = emoji == selected;
            return GestureDetector(
              onTap: () => onSelect(emoji),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 120),
                decoration: BoxDecoration(
                  color: isSelected
                      ? KahootColors.primaryBlue.withValues(alpha: 0.15)
                      : Colors.white,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(
                    color: isSelected
                        ? KahootColors.primaryBlue
                        : Colors.grey.shade300,
                    width: isSelected ? 2.5 : 1.5,
                  ),
                  boxShadow: isSelected
                      ? [
                          BoxShadow(
                            color: KahootColors.primaryBlue.withValues(alpha: 0.25),
                            blurRadius: 6,
                            offset: const Offset(0, 2),
                          ),
                        ]
                      : [],
                ),
                child: Center(
                  child: Text(
                    emoji,
                    style: TextStyle(fontSize: isSelected ? 28 : 24),
                  ),
                ),
              ),
            );
          },
        ),
      ],
    );
  }
}

/// White card text field used on the home screen.
class _RoundedField extends StatelessWidget {
  final TextEditingController controller;
  final String hint;
  final IconData icon;
  final TextInputType? keyboardType;
  final double fontSize;
  final FontWeight fontWeight;
  final double letterSpacing;
  final Key? fieldKey;

  const _RoundedField({
    required this.controller,
    required this.hint,
    required this.icon,
    this.keyboardType,
    this.fontSize = 16,
    this.fontWeight = FontWeight.normal,
    this.letterSpacing = 0,
    this.fieldKey,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.08),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: TextField(
        key: fieldKey,
        controller: controller,
        keyboardType: keyboardType,
        style: TextStyle(
          fontSize: fontSize,
          fontWeight: fontWeight,
          color: KahootColors.textDark,
          letterSpacing: letterSpacing,
        ),
        decoration: InputDecoration(
          hintText: hint,
          prefixIcon: Icon(icon, color: KahootColors.primaryBlue),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: BorderSide.none,
          ),
          filled: true,
          fillColor: Colors.transparent,
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 16,
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// QR scanner — unchanged logic, updated app bar colour
// ---------------------------------------------------------------------------

class _QRScannerScreen extends StatefulWidget {
  const _QRScannerScreen();

  @override
  State<_QRScannerScreen> createState() => _QRScannerScreenState();
}

class _QRScannerScreenState extends State<_QRScannerScreen> {
  bool _scanned = false;
  final MobileScannerController _controller = MobileScannerController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Scan QR Code'),
        backgroundColor: KahootColors.primaryBlue,
        foregroundColor: Colors.white,
        actions: [
          IconButton(
            icon: const Icon(Icons.flip_camera_ios),
            tooltip: 'Flip camera',
            onPressed: () => _controller.switchCamera(),
          ),
        ],
      ),
      body: MobileScanner(
        controller: _controller,
        onDetect: (capture) {
          if (_scanned) return;
          final barcodes = capture.barcodes;
          if (barcodes.isNotEmpty) {
            final raw = barcodes.first.rawValue;
            if (raw != null) {
              _scanned = true;
              Navigator.pop(context, raw);
            }
          }
        },
      ),
    );
  }
}
