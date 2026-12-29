import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/app_state.dart';
import '../../services/api_service.dart';
import '../../theme/app_theme.dart';

class SellerSignupScreen extends StatefulWidget {
  final String? initialMobile;
  final String? initialOtp;

  const SellerSignupScreen({
    super.key,
    this.initialMobile,
    this.initialOtp,
  });

  @override
  State<SellerSignupScreen> createState() => _SellerSignupScreenState();
}

class _SellerSignupScreenState extends State<SellerSignupScreen> {
  int _currentStep = 1;
  bool _isLoading = false;
  String? _errorMessage;

  // Step 1: Mobile & OTP
  late final TextEditingController _mobileController;
  late final TextEditingController _otpController;
  bool _otpSent = false;
  String? _demoOtpNotice;

  // Step 2: GSTIN & PAN
  final _gstinController = TextEditingController();
  final _panController = TextEditingController();
  final _legalNameController = TextEditingController();

  // Step 3: Pennyless Bank
  final _bankAccountController = TextEditingController();
  final _bankIfscController = TextEditingController();

  // Step 4: e-NACH Mandate
  final _mandateIdController = TextEditingController();

  // Step 5 & 6: Dynamic Scoring & Limits from backend
  int _aaScore = 780;
  String _sanctionLimitFormatted = '₹5,00,000';
  String _annualSalesFormatted = 'Audited via GST';
  String _monthlyCashflowFormatted = 'Audited via AA';
  String _ratingTier = 'Prime Low Risk';

  @override
  void initState() {
    super.initState();
    _mobileController = TextEditingController(text: widget.initialMobile ?? '');
    _otpController = TextEditingController(text: widget.initialOtp ?? '');
    if (widget.initialOtp != null && widget.initialOtp!.isNotEmpty) {
      _otpSent = true;
      _currentStep = 2; // Mobile was verified in login screen
    }
  }

  @override
  void dispose() {
    _mobileController.dispose();
    _otpController.dispose();
    _gstinController.dispose();
    _panController.dispose();
    _legalNameController.dispose();
    _bankAccountController.dispose();
    _bankIfscController.dispose();
    _mandateIdController.dispose();
    super.dispose();
  }

  // Step 1: Request OTP
  Future<void> _handleRequestOtp() async {
    final mobile = _mobileController.text.trim();
    if (mobile.length != 10) {
      setState(() => _errorMessage = 'Enter a valid 10-digit mobile number.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final res = await ApiService.requestSellerOtp(mobile);
    setState(() {
      _isLoading = false;
      if (res['success'] == true) {
        _otpSent = true;
        _demoOtpNotice = res['otp']?.toString() ?? res['mockOtp']?.toString();
        if (_demoOtpNotice != null) {
          _otpController.text = _demoOtpNotice!;
        }
      } else {
        _errorMessage = res['error'] ?? 'Failed to send OTP.';
      }
    });
  }

  // Step 1: Verify OTP
  Future<void> _handleVerifyOtp() async {
    final code = _otpController.text.trim();
    if (code.length != 6) {
      setState(() => _errorMessage = 'Enter the 6-digit OTP code.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final res = await ApiService.verifySellerOtp(_mobileController.text.trim(), code);
    setState(() {
      _isLoading = false;
      if (res['success'] == true) {
        _currentStep = 2;
      } else {
        _errorMessage = res['error'] ?? 'OTP verification failed.';
      }
    });
  }

  // Step 2: Validate GSTIN & Auto-Extract PAN via Backend
  Future<void> _handleVerifyGst() async {
    final gstin = _gstinController.text.trim().toUpperCase();
    if (gstin.length != 15) {
      setState(() => _errorMessage = 'GSTIN must be exactly 15 characters.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final res = await ApiService.gstLookup(gstin);
    if (!mounted) return;
    setState(() {
      _isLoading = false;
      if (res['success'] == true) {
        _legalNameController.text = res['legalName'] ?? res['tradeName'] ?? '';
        _panController.text = res['pan'] ?? (gstin.length >= 12 ? gstin.substring(2, 12) : '');
        _currentStep = 3;
      } else {
        _errorMessage = res['error'] ?? 'GSTIN lookup failed.';
      }
    });
  }

  // Step 3: Run Pennyless Bank Verification via Backend
  Future<void> _handlePennyDrop() async {
    final acc = _bankAccountController.text.trim();
    final ifsc = _bankIfscController.text.trim().toUpperCase();
    if (acc.isEmpty || ifsc.isEmpty) {
      setState(() => _errorMessage = 'Enter bank account number and IFSC code.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final res = await ApiService.bankLookup(
      accountNumber: acc,
      ifsc: ifsc,
      legalName: _legalNameController.text.trim(),
    );
    if (!mounted) return;
    setState(() {
      _isLoading = false;
      if (res['success'] == true) {
        _currentStep = 4;
      } else {
        _errorMessage = res['message'] ?? res['error'] ?? 'Bank verification failed.';
      }
    });
  }

  // Step 4: Authorize e-NACH Mandate via Backend
  Future<void> _handleAuthorizeMandate() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final res = await ApiService.enachMandate(
      mobile: _mobileController.text.trim(),
      bankAccountNo: _bankAccountController.text.trim(),
      bankIfsc: _bankIfscController.text.trim().toUpperCase(),
      legalName: _legalNameController.text.trim(),
    );
    if (!mounted) return;
    setState(() {
      _isLoading = false;
      if (res['success'] == true) {
        _mandateIdController.text = res['mandateId'] ?? 'MND-NPCI-${DateTime.now().millisecondsSinceEpoch}';
        _currentStep = 5;
      } else {
        _errorMessage = res['error'] ?? 'e-NACH registration failed.';
      }
    });
  }

  // Step 5: Run Account Aggregator (AA) Scoring via Backend
  Future<void> _handleRunAaScoring() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final res = await ApiService.creditScore(
      gstin: _gstinController.text.trim().toUpperCase(),
      pan: _panController.text.trim().toUpperCase(),
      legalName: _legalNameController.text.trim(),
      mobile: _mobileController.text.trim(),
    );
    if (!mounted) return;
    setState(() {
      _isLoading = false;
      if (res['success'] == true) {
        _aaScore = res['creditScore'] ?? 780;
        _sanctionLimitFormatted = res['sanctionedLimitFormatted'] ?? '₹5,00,000';
        _annualSalesFormatted = res['annualVerifiedSalesFormatted'] ?? 'Audited via GST';
        _monthlyCashflowFormatted = res['monthlyOperatingCashflowFormatted'] ?? 'Audited via AA';
        _ratingTier = res['ratingTier'] ?? 'Prime Low Risk';
        _currentStep = 6;
      } else {
        _errorMessage = res['error'] ?? 'Credit scoring failed.';
      }
    });
  }

  // Step 6: Finalize Signup & Launch Dashboard
  Future<void> _handleCompleteSignup() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final appState = Provider.of<AppState>(context, listen: false);
    final success = await appState.completeSellerSignup(
      mobile: _mobileController.text.trim(),
      legalName: _legalNameController.text.trim(),
      gstin: _gstinController.text.trim().toUpperCase(),
      pan: _panController.text.trim().toUpperCase(),
      bankAccountNo: _bankAccountController.text.trim(),
      bankIfsc: _bankIfscController.text.trim().toUpperCase(),
      enachMandateId: _mandateIdController.text.trim(),
    );

    if (!mounted) return;
    setState(() => _isLoading = false);

    if (success) {
      Navigator.of(context).popUntil((route) => route.isFirst);
    } else {
      setState(() {
        _errorMessage = appState.errorMessage ?? 'Failed to finalize signup.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.bgDark,
      appBar: AppBar(
        backgroundColor: Colors.white,
        titleSpacing: 8,
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Container(height: 1, color: AppTheme.borderDark),
        ),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_rounded, color: AppTheme.midnightNavy),
          onPressed: () {
            if (_currentStep > 1) {
              setState(() {
                _errorMessage = null;
                _currentStep--;
              });
            } else {
              Navigator.of(context).pop();
            }
          },
        ),
        title: Row(
          children: [
            Container(
              width: 28,
              height: 28,
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [AppTheme.indigo, AppTheme.primary],
                  begin: Alignment.bottomLeft,
                  end: Alignment.topRight,
                ),
                borderRadius: BorderRadius.circular(8),
              ),
              child: const Center(
                child: Text(
                  'U',
                  style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 14),
                ),
              ),
            ),
            const SizedBox(width: 9),
            const Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'MSME Seller KYC',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: AppTheme.midnightNavy),
                  ),
                  Text(
                    '6-Step Paperless Facility',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: AppTheme.textMuted),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          Container(
            margin: const EdgeInsets.only(right: 14),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
              color: const Color(0xFFECFDF5),
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: const Color(0xFFA7F3D0)),
            ),
            child: Text(
              'Step $_currentStep / 6',
              style: const TextStyle(
                color: AppTheme.primaryDark,
                fontSize: 11,
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
        ],
      ),
      body: WebGridBackground(
        child: SafeArea(
          child: Column(
            children: [
              _buildStepIndicator(),
              if (_errorMessage != null)
                Container(
                  margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFEF2F2),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFFECACA)),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.error_outline_rounded, color: AppTheme.accentRed, size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _errorMessage!,
                          style: const TextStyle(
                            color: Color(0xFF991B1B),
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              Expanded(
                child: Center(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 580),
                      child: Column(
                        children: [
                          AnimatedSwitcher(
                            duration: const Duration(milliseconds: 300),
                            switchInCurve: Curves.easeOutCubic,
                            switchOutCurve: Curves.easeInCubic,
                            transitionBuilder: (child, anim) {
                              return FadeTransition(
                                opacity: anim,
                                child: SlideTransition(
                                  position: Tween<Offset>(
                                    begin: const Offset(0.04, 0),
                                    end: Offset.zero,
                                  ).animate(anim),
                                  child: child,
                                ),
                              );
                            },
                            child: KeyedSubtree(
                              key: ValueKey(_currentStep),
                              child: _buildCurrentStepContent(),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.lock_outline_rounded, size: 13, color: AppTheme.textMuted),
                              const SizedBox(width: 5),
                              const Flexible(
                                child: Text(
                                  '256-bit Encrypted • RBI Factoring Act Compliant',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    color: AppTheme.textMuted,
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildStepIndicator() {
    final stepTitles = ['Mobile Verification', 'Business & GSTIN', 'Bank Penny-Drop', 'e-NACH Mandate', 'AA Cashflow Score', 'Credit Sanction'];
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(bottom: BorderSide(color: AppTheme.borderDark)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: List.generate(6, (index) {
              final stepNum = index + 1;
              final isCompleted = _currentStep > stepNum;
              final isCurrent = _currentStep == stepNum;
              return Expanded(
                child: Container(
                  height: 4.5,
                  margin: EdgeInsets.only(right: index < 5 ? 6 : 0),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(99),
                    color: isCompleted
                        ? AppTheme.primary
                        : isCurrent
                            ? AppTheme.midnightNavy
                            : const Color(0xFFE2E8F0),
                  ),
                ),
              );
            }),
          ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                stepTitles[_currentStep - 1],
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  color: AppTheme.midnightNavy,
                ),
              ),
              Text(
                '${((_currentStep / 6) * 100).round()}% Complete',
                style: const TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  color: AppTheme.primaryDark,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildCurrentStepContent() {
    switch (_currentStep) {
      case 1:
        return _buildStep1MobileOtp();
      case 2:
        return _buildStep2Gstin();
      case 3:
        return _buildStep3PennyDrop();
      case 4:
        return _buildStep4Enach();
      case 5:
        return _buildStep5AaScoring();
      case 6:
        return _buildStep6SanctionApproved();
      default:
        return const SizedBox.shrink();
    }
  }

  Widget _buildStepHeader({
    required IconData icon,
    required Color iconBg,
    required Color iconColor,
    required String badge,
    required String title,
    required String subtitle,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: iconBg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: iconColor.withValues(alpha: 0.25)),
              ),
              child: Icon(icon, color: iconColor, size: 20),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    badge.toUpperCase(),
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.8,
                      color: iconColor,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    title,
                    style: const TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w900,
                      color: AppTheme.midnightNavy,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Text(
          subtitle,
          style: const TextStyle(
            color: AppTheme.textSecondary,
            fontSize: 12.5,
            height: 1.4,
          ),
        ),
      ],
    );
  }

  // STEP 1: Mobile OTP
  Widget _buildStep1MobileOtp() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: AppTheme.luxuryCardDecoration(radius: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildStepHeader(
            icon: Icons.phone_android_rounded,
            iconBg: const Color(0xFFECFDF5),
            iconColor: AppTheme.primaryDark,
            badge: 'Stage 01 • Identity',
            title: 'Mobile OTP Verification',
            subtitle: 'We will send a 6-digit SMS verification code to authenticate your business signatory number.',
          ),
          const SizedBox(height: 20),
          const Text(
            'Mobile Number',
            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF334155)),
          ),
          const SizedBox(height: 6),
          TextField(
            controller: _mobileController,
            keyboardType: TextInputType.phone,
            maxLength: 10,
            enabled: !_otpSent,
            style: const TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.w600),
            decoration: const InputDecoration(
              hintText: '9876543210',
              prefixText: '+91  ',
              prefixStyle: TextStyle(color: AppTheme.textSecondary, fontWeight: FontWeight.w700),
              prefixIcon: Icon(Icons.smartphone_rounded, color: AppTheme.textMuted),
              counterText: '',
            ),
          ),
          const SizedBox(height: 16),
          if (!_otpSent) ...[
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFFEEF2FF), Color(0xFFECFDF5)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: const Color(0xFFC7D2FE)),
              ),
              child: const Wrap(
                alignment: WrapAlignment.center,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 10,
                runSpacing: 6,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.bolt_rounded, size: 14, color: AppTheme.indigo),
                      SizedBox(width: 3),
                      Text('Up to ₹5L', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: AppTheme.midnightNavy)),
                    ],
                  ),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.schedule_rounded, size: 14, color: AppTheme.primaryDark),
                      SizedBox(width: 3),
                      Text('24h Disbursal', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: AppTheme.primaryDark)),
                    ],
                  ),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.verified_user_rounded, size: 14, color: AppTheme.indigo),
                      SizedBox(width: 3),
                      Text('100% Paperless', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: AppTheme.indigo)),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              height: 50,
              child: ElevatedButton.icon(
                onPressed: _isLoading ? null : _handleRequestOtp,
                icon: _isLoading
                    ? const SizedBox.shrink()
                    : const Icon(Icons.arrow_forward_rounded, size: 18),
                label: _isLoading
                    ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Send Verification OTP', style: TextStyle(fontWeight: FontWeight.w700)),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.midnightNavy,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
              ),
            ),
          ]
          else ...[
            if (_demoOtpNotice != null)
              Container(
                margin: const EdgeInsets.only(bottom: 14),
                padding: const EdgeInsets.all(11),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFFBEB),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFFDE68A)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.info_outline_rounded, color: Color(0xFFB45309), size: 17),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Sandbox OTP: $_demoOtpNotice (auto-filled)',
                        style: const TextStyle(color: Color(0xFF92400E), fontSize: 12, fontWeight: FontWeight.w600),
                      ),
                    ),
                  ],
                ),
              ),
            const Text(
              '6-Digit OTP',
              style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF334155)),
            ),
            const SizedBox(height: 6),
            TextField(
              controller: _otpController,
              keyboardType: TextInputType.number,
              maxLength: 6,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, letterSpacing: 8, color: AppTheme.midnightNavy),
              decoration: const InputDecoration(
                hintText: '••••••',
                counterText: '',
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              height: 48,
              child: ElevatedButton(
                onPressed: _isLoading ? null : _handleVerifyOtp,
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.primary,
                  foregroundColor: Colors.white,
                ),
                child: _isLoading
                    ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Verify & Continue'),
              ),
            ),
            const SizedBox(height: 6),
            TextButton(
              onPressed: _handleRequestOtp,
              child: const Text('Resend OTP', style: TextStyle(color: AppTheme.primaryDark, fontWeight: FontWeight.w700)),
            ),
          ],
        ],
      ),
    );
  }

  // STEP 2: GSTIN & PAN
  Widget _buildStep2Gstin() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: AppTheme.luxuryCardDecoration(radius: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildStepHeader(
            icon: Icons.business_center_rounded,
            iconBg: const Color(0xFFF0F9FF),
            iconColor: const Color(0xFF0369A1),
            badge: 'Stage 02 • Statutory KYB',
            title: 'Business GSTIN & PAN Lookup',
            subtitle: 'Enter your 15-character GSTIN to auto-fetch your registered legal entity name and PAN from GSTN.',
          ),
          const SizedBox(height: 20),
          const Text(
            '15-Character GSTIN',
            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF334155)),
          ),
          const SizedBox(height: 6),
          TextField(
            controller: _gstinController,
            textCapitalization: TextCapitalization.characters,
            maxLength: 15,
            style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w700, color: AppTheme.midnightNavy),
            decoration: const InputDecoration(
              hintText: '27AABCU9603R1ZX',
              prefixIcon: Icon(Icons.apartment_rounded, color: AppTheme.textMuted),
              counterText: '',
            ),
            onChanged: (val) {
              if (val.length >= 12) {
                _panController.text = val.substring(2, 12).toUpperCase();
              }
            },
          ),
          const SizedBox(height: 14),
          const Text(
            'Corporate PAN (Auto-Extracted)',
            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF334155)),
          ),
          const SizedBox(height: 6),
          TextField(
            controller: _panController,
            textCapitalization: TextCapitalization.characters,
            maxLength: 10,
            style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w600),
            decoration: const InputDecoration(
              hintText: 'AABCU9603R',
              prefixIcon: Icon(Icons.credit_card_rounded, color: AppTheme.textMuted),
              counterText: '',
            ),
          ),
          const SizedBox(height: 14),
          const Text(
            'Registered Legal Name',
            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF334155)),
          ),
          const SizedBox(height: 6),
          TextField(
            controller: _legalNameController,
            style: const TextStyle(fontWeight: FontWeight.w600),
            decoration: const InputDecoration(
              hintText: 'Auto-populated on GST verify',
              prefixIcon: Icon(Icons.storefront_rounded, color: AppTheme.textMuted),
            ),
          ),
          const SizedBox(height: 22),
          SizedBox(
            height: 48,
            child: ElevatedButton(
              onPressed: _isLoading ? null : _handleVerifyGst,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.midnightNavy,
                foregroundColor: Colors.white,
              ),
              child: _isLoading
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Text('Verify GST & Continue →'),
            ),
          ),
        ],
      ),
    );
  }

  // STEP 3: Pennyless Bank Verification
  Widget _buildStep3PennyDrop() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: AppTheme.luxuryCardDecoration(radius: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildStepHeader(
            icon: Icons.account_balance_rounded,
            iconBg: const Color(0xFFECFDF5),
            iconColor: AppTheme.primaryDark,
            badge: 'Stage 03 • Pennyless AVS',
            title: 'Bank Account Verification',
            subtitle: 'NPCI Pennyless verification confirms your current account matches your GST legal name without ₹1 transfer.',
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppTheme.borderDark),
            ),
            child: Row(
              children: [
                const Icon(Icons.shield_outlined, size: 16, color: AppTheme.primaryDark),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Verifying ownership for: ${_legalNameController.text}',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppTheme.midnightNavy),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          const Text(
            'Current Account Number',
            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF334155)),
          ),
          const SizedBox(height: 6),
          TextField(
            controller: _bankAccountController,
            keyboardType: TextInputType.number,
            style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w700),
            decoration: const InputDecoration(
              hintText: '50200012345678',
              prefixIcon: Icon(Icons.account_balance_wallet_outlined, color: AppTheme.textMuted),
            ),
          ),
          const SizedBox(height: 14),
          const Text(
            'IFSC Code',
            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF334155)),
          ),
          const SizedBox(height: 6),
          TextField(
            controller: _bankIfscController,
            textCapitalization: TextCapitalization.characters,
            style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w700),
            decoration: const InputDecoration(
              hintText: 'HDFC0001234',
              prefixIcon: Icon(Icons.pin_outlined, color: AppTheme.textMuted),
            ),
          ),
          const SizedBox(height: 22),
          SizedBox(
            height: 48,
            child: ElevatedButton(
              onPressed: _isLoading ? null : _handlePennyDrop,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.primary,
                foregroundColor: Colors.white,
              ),
              child: _isLoading
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Text('Verify Bank Account (Pennyless)'),
            ),
          ),
        ],
      ),
    );
  }

  // STEP 4: e-NACH Mandate
  Widget _buildStep4Enach() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: AppTheme.luxuryCardDecoration(radius: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildStepHeader(
            icon: Icons.verified_user_outlined,
            iconBg: const Color(0xFFFFFBEB),
            iconColor: const Color(0xFFB45309),
            badge: 'Stage 04 • NPCI Security Lock',
            title: 'e-NACH Recourse Mandate',
            subtitle: 'Registers a digital NPCI debit mandate for automated with-recourse protection under RBI guidelines.',
          ),
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppTheme.borderDark),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'MANDATE PARAMETERS',
                  style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: AppTheme.textMuted, letterSpacing: 0.8),
                ),
                const SizedBox(height: 10),
                _buildDetailRow('Bank A/C', _bankAccountController.text),
                _buildDetailRow('IFSC', _bankIfscController.text.toUpperCase()),
                _buildDetailRow('Maximum Ceiling', '₹5,00,000'),
                _buildDetailRow('Frequency', 'As & when presented'),
                _buildDetailRow('Purpose', 'Factoring Recourse Settlement'),
              ],
            ),
          ),
          const SizedBox(height: 22),
          SizedBox(
            height: 48,
            child: ElevatedButton(
              onPressed: _isLoading ? null : _handleAuthorizeMandate,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.midnightNavy,
                foregroundColor: Colors.white,
              ),
              child: _isLoading
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Text('Authorize Mandate via NetBanking / Aadhaar'),
            ),
          ),
        ],
      ),
    );
  }

  // STEP 5: Account Aggregator Scoring
  Widget _buildStep5AaScoring() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: AppTheme.luxuryCardDecoration(radius: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildStepHeader(
            icon: Icons.analytics_outlined,
            iconBg: const Color(0xFFFAF5FF),
            iconColor: const Color(0xFF7E22CE),
            badge: 'Stage 05 • RBI Account Aggregator',
            title: 'Cash-Flow Credit Appraisal',
            subtitle: 'Securely analyzes 12 months of verified GST returns and bank cash flows to calculate your revolving limit.',
          ),
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppTheme.borderDark),
            ),
            child: Column(
              children: [
                const Icon(Icons.account_tree_outlined, color: Color(0xFF7E22CE), size: 32),
                const SizedBox(height: 8),
                const Text(
                  'Consent Ready via Account Aggregator',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5, color: AppTheme.midnightNavy),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Direct read-only FIP statement appraisal.',
                  style: TextStyle(color: AppTheme.textMuted, fontSize: 11.5),
                ),
                const SizedBox(height: 14),
                const Divider(),
                const SizedBox(height: 8),
                _buildDetailRow('GST Returns', '12 Months Active Flows'),
                _buildDetailRow('Tax History', 'GSTR-1 & GSTR-3B Verified'),
                _buildDetailRow('Underwriting Mode', 'Automated Cash-Flow Line'),
              ],
            ),
          ),
          const SizedBox(height: 22),
          SizedBox(
            height: 48,
            child: ElevatedButton(
              onPressed: _isLoading ? null : _handleRunAaScoring,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.primary,
                foregroundColor: Colors.white,
              ),
              child: _isLoading
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Text('Fetch Data & Calculate Credit Line'),
            ),
          ),
        ],
      ),
    );
  }

  // STEP 6: Sanction Approved
  Widget _buildStep6SanctionApproved() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: AppTheme.luxuryCardDecoration(
            borderColor: const Color(0xFFA7F3D0),
            radius: 24,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: const Color(0xFFECFDF5),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: const Color(0xFFA7F3D0)),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.check_circle_rounded, color: AppTheme.primary, size: 14),
                        SizedBox(width: 5),
                        Text(
                          'SANCTION APPROVED',
                          style: TextStyle(
                            color: AppTheme.primaryDark,
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: AppTheme.midnightNavy,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Text(
                      'Score $_aaScore / 900',
                      style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w800),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              const Text(
                'Sanctioned Revolving Credit Limit',
                style: TextStyle(color: AppTheme.textMuted, fontSize: 12, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 4),
              Text(
                _sanctionLimitFormatted,
                style: const TextStyle(
                  color: AppTheme.midnightNavy,
                  fontSize: 30,
                  fontWeight: FontWeight.w900,
                  fontFamily: 'monospace',
                  letterSpacing: -0.5,
                ),
              ),
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: AppTheme.borderDark),
                ),
                child: Column(
                  children: [
                    _buildDetailRow('Entity', _legalNameController.text),
                    _buildDetailRow('GSTIN', _gstinController.text.toUpperCase()),
                    _buildDetailRow('Audited Turnover', _annualSalesFormatted),
                    _buildDetailRow('Monthly Cashflow', _monthlyCashflowFormatted),
                    _buildDetailRow('Risk Tier', _ratingTier),
                    _buildDetailRow('e-NACH Mandate', 'ACTIVE (${_mandateIdController.text})'),
                    _buildDetailRow('Bank Status', 'Pennyless Verified'),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        const Text(
          'Your account is ready. Upload your first invoice against Tata Motors or other corporate buyers to unlock 84% advance cash.',
          style: TextStyle(color: AppTheme.textSecondary, fontSize: 12, height: 1.4),
          textAlign: TextAlign.center,
        ),                   
        const SizedBox(height: 18),
        SizedBox(
          height: 50,
          child: ElevatedButton(
            onPressed: _isLoading ? null : _handleCompleteSignup,
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.midnightNavy,
              foregroundColor: Colors.white,
            ),
            child: _isLoading
                ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Text('Access Treasury Dashboard →'),
          ),
        ),
      ],
    );
  }

  Widget _buildDetailRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4.5),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Flexible(
            flex: 2,
            child: Text(label, style: const TextStyle(color: AppTheme.textMuted, fontSize: 11.5)),
          ),
          const SizedBox(width: 8),
          Flexible(
            flex: 3,
            child: Text(
              value.isEmpty ? '-' : value,
              textAlign: TextAlign.end,
              style: const TextStyle(color: AppTheme.midnightNavy, fontSize: 11.5, fontWeight: FontWeight.w700),
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );
  }
}
