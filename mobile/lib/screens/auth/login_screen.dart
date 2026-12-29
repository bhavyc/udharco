import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/app_state.dart';
import '../../services/api_service.dart';
import '../../theme/app_theme.dart';
import 'seller_signup_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> with SingleTickerProviderStateMixin {
  final _mobileController = TextEditingController();
  final _otpController = TextEditingController();
  late final AnimationController _entryCtrl;
  bool _otpSent = false;

  bool _isSubmitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _entryCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 650),
    )..forward();
  }

  @override
  void dispose() {
    _entryCtrl.dispose();
    _mobileController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  Future<void> _handleRequestOtp() async {
    final mobile = _mobileController.text.trim();
    if (mobile.length != 10) {
      setState(() => _error = 'Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    setState(() {
      _isSubmitting = true;
      _error = null;
    });

    final res = await ApiService.requestSellerOtp(mobile);
    if (!mounted) return;
    setState(() {
      _isSubmitting = false;
      if (res['success'] == true) {
        _otpSent = true;
      } else {
        _error = res['error'] ?? 'Failed to send OTP.';
      }
    });
  }

  Future<void> _handleVerifySellerOtp() async {
    final code = _otpController.text.trim();
    if (code.length != 6) {
      setState(() => _error = 'Please enter the 6-digit OTP code.');
      return;
    }

    setState(() {
      _isSubmitting = true;
      _error = null;
    });

    final res = await ApiService.verifySellerOtp(_mobileController.text.trim(), code);

    if (res['needsOnboarding'] == true) {
      if (!mounted) return;
      setState(() => _isSubmitting = false);
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => SellerSignupScreen(
            initialMobile: _mobileController.text.trim(),
            initialOtp: code,
          ),
        ),
      );
      return;
    }

    if (!mounted) return;
    final appState = Provider.of<AppState>(context, listen: false);
    final success = await appState.loginSeller(
      mobile: _mobileController.text.trim(),
      code: code,
    );

    if (!mounted) return;
    setState(() {
      _isSubmitting = false;
      if (!success) {
        _error = appState.errorMessage ?? 'OTP verification failed.';
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final fadeAnim = CurvedAnimation(parent: _entryCtrl, curve: Curves.easeOutCubic);

    return Scaffold(
      backgroundColor: AppTheme.bgDark,
      body: WebGridBackground(
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: AnimatedBuilder(
                  animation: fadeAnim,
                  builder: (context, child) {
                    return Opacity(
                      opacity: fadeAnim.value,
                      child: Transform.translate(
                        offset: Offset(0, 20 * (1 - fadeAnim.value)),
                        child: child,
                      ),
                    );
                  },
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Brand Mark
                      Center(
                        child: Column(
                          children: [
                            Container(
                              width: 54,
                              height: 54,
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(
                                  colors: [Color(0xFF0F172A), AppTheme.primary],
                                  begin: Alignment.bottomLeft,
                                  end: Alignment.topRight,
                                ),
                                borderRadius: BorderRadius.circular(16),
                                boxShadow: [
                                  BoxShadow(
                                    color: AppTheme.primary.withValues(alpha: 0.25),
                                    blurRadius: 20,
                                    offset: const Offset(0, 8),
                                  ),
                                ],
                              ),
                              child: const Center(
                                child: Text(
                                  'U',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w900,
                                    fontSize: 24,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: 14),
                            const Text(
                              'UdharCo',
                              style: TextStyle(
                                fontSize: 28,
                                fontWeight: FontWeight.w900,
                                letterSpacing: -0.6,
                                color: AppTheme.midnightNavy,
                              ),
                            ),
                            const SizedBox(height: 6),
                            const Text(
                              'Instant MSME Working Capital & Escrow',
                              style: TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                                color: AppTheme.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),

                      const SizedBox(height: 26),

                      // Clean Animated Auth Card
                      Container(
                        padding: const EdgeInsets.all(24),
                        decoration: AppTheme.luxuryCardDecoration(radius: 26),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (_error != null)
                              Container(
                                margin: const EdgeInsets.only(bottom: 16),
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFFEF2F2),
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(color: const Color(0xFFFECACA)),
                                ),
                                child: Row(
                                  children: [
                                    const Icon(Icons.error_outline, color: AppTheme.accentRed, size: 17),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        _error!,
                                        style: const TextStyle(
                                          fontSize: 12,
                                          color: Color(0xFF991B1B),
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),

                            AnimatedSwitcher(
                              duration: const Duration(milliseconds: 300),
                              switchInCurve: Curves.easeOutCubic,
                              switchOutCurve: Curves.easeInCubic,
                              transitionBuilder: (child, anim) {
                                return FadeTransition(
                                  opacity: anim,
                                  child: SlideTransition(
                                    position: Tween<Offset>(
                                      begin: const Offset(0.05, 0),
                                      end: Offset.zero,
                                    ).animate(anim),
                                    child: child,
                                  ),
                                );
                              },
                              child: !_otpSent
                                  ? Column(
                                      key: const ValueKey('mobile_step'),
                                      crossAxisAlignment: CrossAxisAlignment.stretch,
                                      children: [
                                        const Text(
                                          'Sign in with Mobile',
                                          style: TextStyle(
                                            fontSize: 17,
                                            fontWeight: FontWeight.w800,
                                            color: AppTheme.midnightNavy,
                                          ),
                                        ),
                                        const SizedBox(height: 4),
                                        const Text(
                                          'Enter your registered 10-digit business mobile.',
                                          style: TextStyle(fontSize: 12, color: AppTheme.textMuted),
                                        ),
                                        const SizedBox(height: 18),
                                        Container(
                                          decoration: BoxDecoration(
                                            color: Colors.white,
                                            borderRadius: BorderRadius.circular(14),
                                            border: Border.all(color: const Color(0xFFCBD5E1)),
                                          ),
                                          child: Row(
                                            children: [
                                              Container(
                                                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 15),
                                                decoration: const BoxDecoration(
                                                  color: Color(0xFFF8FAFC),
                                                  borderRadius: BorderRadius.horizontal(left: Radius.circular(13)),
                                                  border: Border(right: BorderSide(color: Color(0xFFE2E8F0))),
                                                ),
                                                child: const Text(
                                                  '+91',
                                                  style: TextStyle(
                                                    color: AppTheme.textSecondary,
                                                    fontSize: 13.5,
                                                    fontWeight: FontWeight.w700,
                                                  ),
                                                ),
                                              ),
                                              Expanded(
                                                child: TextField(
                                                  controller: _mobileController,
                                                  keyboardType: TextInputType.phone,
                                                  maxLength: 10,
                                                  style: const TextStyle(
                                                    color: AppTheme.textPrimary,
                                                    fontSize: 15,
                                                    fontWeight: FontWeight.w700,
                                                    letterSpacing: 0.6,
                                                  ),
                                                  decoration: const InputDecoration(
                                                    hintText: '9876543210',
                                                    counterText: '',
                                                    border: InputBorder.none,
                                                    enabledBorder: InputBorder.none,
                                                    focusedBorder: InputBorder.none,
                                                    filled: false,
                                                    contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 15),
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        const SizedBox(height: 18),
                                        SizedBox(
                                          height: 50,
                                          child: ElevatedButton(
                                            onPressed: _isSubmitting ? null : _handleRequestOtp,
                                            style: ElevatedButton.styleFrom(
                                              backgroundColor: AppTheme.midnightNavy,
                                              foregroundColor: Colors.white,
                                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                                            ),
                                            child: _isSubmitting
                                                ? const SizedBox(
                                                    height: 20,
                                                    width: 20,
                                                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                                  )
                                                : const Row(
                                                    mainAxisAlignment: MainAxisAlignment.center,
                                                    children: [
                                                      Text('Continue', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                                                      SizedBox(width: 8),
                                                      Icon(Icons.arrow_forward_rounded, size: 17),
                                                    ],
                                                  ),
                                          ),
                                        ),
                                      ],
                                    )
                                  : Column(
                                      key: const ValueKey('otp_step'),
                                      crossAxisAlignment: CrossAxisAlignment.stretch,
                                      children: [
                                        Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            const Text(
                                              'Verify 6-Digit OTP',
                                              style: TextStyle(
                                                fontSize: 17,
                                                fontWeight: FontWeight.w800,
                                                color: AppTheme.midnightNavy,
                                              ),
                                            ),
                                            GestureDetector(
                                              onTap: () => setState(() {
                                                _otpSent = false;
                                                _otpController.clear();
                                              }),
                                              child: const Text(
                                                'Change',
                                                style: TextStyle(
                                                  color: AppTheme.primaryDark,
                                                  fontSize: 12.5,
                                                  fontWeight: FontWeight.w700,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          'Sent to +91 ${_mobileController.text.trim()}',
                                          style: const TextStyle(fontSize: 12, color: AppTheme.textMuted),
                                        ),
                                        const SizedBox(height: 18),
                                        TextField(
                                          controller: _otpController,
                                          keyboardType: TextInputType.number,
                                          maxLength: 6,
                                          textAlign: TextAlign.center,
                                          style: const TextStyle(
                                            color: AppTheme.textPrimary,
                                            fontSize: 22,
                                            letterSpacing: 10,
                                            fontWeight: FontWeight.w800,
                                          ),
                                          decoration: const InputDecoration(
                                            hintText: '••••••',
                                            hintStyle: TextStyle(color: Color(0xFF94A3B8), letterSpacing: 10),
                                            counterText: '',
                                          ),
                                        ),
                                        const SizedBox(height: 18),
                                        SizedBox(
                                          height: 50,
                                          child: ElevatedButton(
                                            onPressed: _isSubmitting ? null : _handleVerifySellerOtp,
                                            style: ElevatedButton.styleFrom(
                                              backgroundColor: AppTheme.primary,
                                              foregroundColor: Colors.white,
                                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                                            ),
                                            child: _isSubmitting
                                                ? const SizedBox(
                                                    height: 20,
                                                    width: 20,
                                                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                                  )
                                                : const Row(
                                                    mainAxisAlignment: MainAxisAlignment.center,
                                                    children: [
                                                      Text('Unlock Treasury', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                                                      SizedBox(width: 8),
                                                      Icon(Icons.lock_open_rounded, size: 17),
                                                    ],
                                                  ),
                                          ),
                                        ),
                                      ],
                                    ),
                            ),
                          ],
                        ),
                      ),

                      const SizedBox(height: 16),

                      InkWell(
                        onTap: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(builder: (_) => const SellerSignupScreen()),
                          );
                        },
                        borderRadius: BorderRadius.circular(16),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                          decoration: AppTheme.luxuryCardDecoration(radius: 16),
                          child: const Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.verified_user_outlined, color: AppTheme.primaryDark, size: 17),
                              SizedBox(width: 8),
                              Flexible(
                                child: Text(
                                  'New MSME? Complete 6-Step Instant KYC',
                                  style: TextStyle(
                                    color: AppTheme.midnightNavy,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 12.5,
                                  ),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              SizedBox(width: 4),
                              Icon(Icons.arrow_forward_ios_rounded, color: AppTheme.textMuted, size: 13),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
