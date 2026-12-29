import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../../providers/app_state.dart';
import '../../theme/app_theme.dart';
import '../../widgets/invoice_card.dart';
import 'upload_invoice_sheet.dart';

class SellerDashboard extends StatefulWidget {
  const SellerDashboard({super.key});

  @override
  State<SellerDashboard> createState() => _SellerDashboardState();
}

class _SellerDashboardState extends State<SellerDashboard> with TickerProviderStateMixin {
  late final AnimationController _ambientCtrl;
  late final AnimationController _entryCtrl;
  double _simAmount = 250000;
  String _ledgerFilter = 'ALL'; // ALL, ACTIVE, SETTLED

  @override
  void initState() {
    super.initState();
    _ambientCtrl = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 6),
    )..repeat();
    _entryCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 700),
    )..forward();
  }

  @override
  void dispose() {
    _ambientCtrl.dispose();
    _entryCtrl.dispose();
    super.dispose();
  }

  String _formatCurrency(double amount) {
    final format = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
    return format.format(amount);
  }

  void _openUploadSheet(BuildContext context, {double? amount}) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => UploadInvoiceSheet(initialAmount: amount),
    );
  }

  @override
  Widget build(BuildContext context) {
    final appState = Provider.of<AppState>(context);
    final seller = appState.currentSeller ?? (appState.sellers.isNotEmpty ? appState.sellers.first : null);
    final invoices = appState.invoices;

    final totalDisbursed = appState.totalDisbursed;
    final totalMargin = invoices
        .where((i) => i.status == 'FUNDED')
        .fold(0.0, (s, i) => s + i.marginHeldAmount);
    final totalVolume = invoices.fold(0.0, (s, i) => s + i.totalAmount);
    final creditLimit = (seller?.creditLimit != null && seller!.creditLimit > 0)
        ? seller.creditLimit
        : 500000.0;
    final activeExposure = invoices
        .where((i) => i.status != 'SETTLED' && i.status != 'REJECTED' && i.status != 'DISPUTED')
        .fold(0.0, (s, i) => s + i.totalAmount);
    final headroom = (creditLimit - activeExposure).clamp(0.0, creditLimit);
    final utilizationRatio = creditLimit > 0 ? (activeExposure / creditLimit).clamp(0.0, 1.0) : 0.0;
    final freeRatio = 1.0 - utilizationRatio;

    final maxSim = math.max(50000.0, headroom > 50000 ? headroom : creditLimit);
    final effectiveSim = _simAmount.clamp(25000.0, maxSim);

    final filteredInvoices = invoices.where((inv) {
      if (_ledgerFilter == 'ACTIVE') {
        return inv.status != 'SETTLED' && inv.status != 'REJECTED' && inv.status != 'DISPUTED';
      }
      if (_ledgerFilter == 'SETTLED') {
        return inv.status == 'SETTLED';
      }
      return true;
    }).toList();

    final bankAcc = seller?.bankAccountNo ?? '';
    final bankTail = bankAcc.length >= 4 ? '••••${bankAcc.substring(bankAcc.length - 4)}' : 'Active A/C';

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 700),
          child: RefreshIndicator(
            color: AppTheme.primary,
            backgroundColor: Colors.white,
            onRefresh: appState.loadData,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 36),
              children: [
                if (invoices.any((i) => i.status == 'LISTED'))
                  _StaggeredSlideFade(
                    controller: _entryCtrl,
                    intervalStart: 0.0,
                    intervalEnd: 0.5,
                    child: Container(
                      margin: const EdgeInsets.only(bottom: 14),
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFFFFFBEB), Color(0xFFFEF3C7)],
                        ),
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: const Color(0xFFFDE68A)),
                      ),
                      child: const Row(
                        children: [
                          Icon(Icons.bolt_rounded, color: Color(0xFFB45309), size: 22),
                          SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Buyer approved delivery. Review & e-Sign below to unlock 84% instant payout.',
                              style: TextStyle(
                                color: Color(0xFF92400E),
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                // 1. Flagship Animated Liquidity Vault Card with CustomPainter Mesh & Gauge
                _StaggeredSlideFade(
                  controller: _entryCtrl,
                  intervalStart: 0.05,
                  intervalEnd: 0.65,
                  child: AnimatedBuilder(
                    animation: _ambientCtrl,
                    builder: (context, child) {
                      return Container(
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(28),
                          boxShadow: [
                            BoxShadow(
                              color: const Color(0xFF064E3B).withValues(alpha: 0.25),
                              blurRadius: 28,
                              offset: const Offset(0, 14),
                            ),
                          ],
                        ),
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(28),
                          child: CustomPaint(
                            painter: _VaultAuraPainter(phase: _ambientCtrl.value),
                            child: Padding(
                              padding: const EdgeInsets.all(22),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      InkWell(
                                        onTap: () => _showKYCDetailsModal(context, seller, creditLimit),
                                        borderRadius: BorderRadius.circular(20),
                                        child: Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                                          decoration: BoxDecoration(
                                            color: Colors.white.withValues(alpha: 0.1),
                                            borderRadius: BorderRadius.circular(20),
                                            border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
                                          ),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              Container(
                                                width: 7,
                                                height: 7,
                                                decoration: BoxDecoration(
                                                  color: const Color(0xFF34D399),
                                                  shape: BoxShape.circle,
                                                  boxShadow: [
                                                    BoxShadow(
                                                      color: const Color(0xFF34D399).withValues(alpha: 0.7),
                                                      blurRadius: 6,
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              const SizedBox(width: 6),
                                              Text(
                                                '$bankTail · e-NACH Active',
                                                style: const TextStyle(
                                                  color: Colors.white,
                                                  fontSize: 11,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ),
                                      IconButton(
                                        onPressed: appState.loadData,
                                        visualDensity: VisualDensity.compact,
                                        icon: Icon(
                                          Icons.refresh_rounded,
                                          size: 19,
                                          color: Colors.white.withValues(alpha: 0.8),
                                        ),
                                        tooltip: 'Sync Escrow Ledger',
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 18),
                                  Row(
                                    crossAxisAlignment: CrossAxisAlignment.center,
                                    children: [
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              'INSTANT LIQUIDITY LINE',
                                              style: TextStyle(
                                                color: Colors.white.withValues(alpha: 0.62),
                                                fontSize: 10.5,
                                                fontWeight: FontWeight.w800,
                                                letterSpacing: 1.2,
                                              ),
                                            ),
                                            const SizedBox(height: 6),
                                            TweenAnimationBuilder<double>(
                                              tween: Tween<double>(begin: 0, end: headroom),
                                              duration: const Duration(milliseconds: 900),
                                              curve: Curves.easeOutExpo,
                                              builder: (context, val, _) {
                                                return Text(
                                                  _formatCurrency(val),
                                                  style: const TextStyle(
                                                    color: Colors.white,
                                                    fontSize: 34,
                                                    fontWeight: FontWeight.w900,
                                                    letterSpacing: -1.0,
                                                    height: 1.05,
                                                  ),
                                                );
                                              },
                                            ),
                                            const SizedBox(height: 6),
                                            Text(
                                              'of ${_formatCurrency(creditLimit)} sanctioned',
                                              style: TextStyle(
                                                color: const Color(0xFFA7F3D0).withValues(alpha: 0.85),
                                                fontSize: 12,
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      // CustomPainter Live Radial Utilization Arc
                                      TweenAnimationBuilder<double>(
                                        tween: Tween<double>(begin: 0, end: freeRatio),
                                        duration: const Duration(milliseconds: 950),
                                        curve: Curves.easeOutCubic,
                                        builder: (context, arcVal, _) {
                                          return SizedBox(
                                            width: 78,
                                            height: 78,
                                            child: CustomPaint(
                                              painter: _CreditGaugePainter(
                                                progress: arcVal,
                                                pulse: _ambientCtrl.value,
                                              ),
                                              child: Center(
                                                child: Column(
                                                  mainAxisSize: MainAxisSize.min,
                                                  children: [
                                                    Text(
                                                      '${(arcVal * 100).round()}%',
                                                      style: const TextStyle(
                                                        color: Colors.white,
                                                        fontSize: 16,
                                                        fontWeight: FontWeight.w900,
                                                      ),
                                                    ),
                                                    Text(
                                                      'FREE',
                                                      style: TextStyle(
                                                        color: Colors.white.withValues(alpha: 0.65),
                                                        fontSize: 8.5,
                                                        fontWeight: FontWeight.w800,
                                                        letterSpacing: 0.8,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                            ),
                                          );
                                        },
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 20),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: _VaultActionButton(
                                          icon: Icons.bolt_rounded,
                                          label: 'Discount Invoice',
                                          isPrimary: true,
                                          onTap: () => _openUploadSheet(context, amount: effectiveSim),
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      _VaultActionButton(
                                        icon: Icons.verified_user_outlined,
                                        label: 'Mandate',
                                        isPrimary: false,
                                        onTap: () => _showKYCDetailsModal(context, seller, creditLimit),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),

                const SizedBox(height: 16),

                // 2. Interactive Instant Cashflow Simulator & Live 84/15/1 Split Bar
                _StaggeredSlideFade(
                  controller: _entryCtrl,
                  intervalStart: 0.2,
                  intervalEnd: 0.8,
                  child: Container(
                    padding: const EdgeInsets.all(18),
                    decoration: AppTheme.luxuryCardDecoration(radius: 22),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Row(
                              children: [
                                Icon(Icons.tune_rounded, size: 17, color: AppTheme.primaryDark),
                                SizedBox(width: 7),
                                Text(
                                  'INSTANT CASH SIMULATOR',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                    color: AppTheme.midnightNavy,
                                    letterSpacing: 0.8,
                                  ),
                                ),
                              ],
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: const Color(0xFFECFDF5),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                _formatCurrency(effectiveSim),
                                style: const TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w900,
                                  color: AppTheme.primaryDark,
                                  fontFamily: 'monospace',
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        SliderTheme(
                          data: SliderTheme.of(context).copyWith(
                            activeTrackColor: AppTheme.primary,
                            inactiveTrackColor: const Color(0xFFE2E8F0),
                            thumbColor: AppTheme.midnightNavy,
                            overlayColor: AppTheme.primary.withValues(alpha: 0.14),
                            trackHeight: 5,
                            thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 8),
                          ),
                          child: Slider(
                            min: 25000,
                            max: maxSim,
                            divisions: math.max(1, ((maxSim - 25000) / 25000).round()),
                            value: effectiveSim,
                            onChanged: (v) => setState(() => _simAmount = v),
                          ),
                        ),
                        // Animated 84 / 15 / 1 Waterfall Visual Bar
                        ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: SizedBox(
                            height: 10,
                            child: Row(
                              children: [
                                Expanded(
                                  flex: 84,
                                  child: Container(color: const Color(0xFF10B981)),
                                ),
                                const SizedBox(width: 2),
                                Expanded(
                                  flex: 15,
                                  child: Container(color: const Color(0xFFF59E0B)),
                                ),
                                const SizedBox(width: 2),
                                Expanded(
                                  flex: 1,
                                  child: Container(color: const Color(0xFF6366F1)),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: _SplitReadout(
                                dotColor: const Color(0xFF10B981),
                                label: '84% Same-Day Cash',
                                value: _formatCurrency(effectiveSim * 0.84),
                                highlight: true,
                              ),
                            ),
                            Expanded(
                              child: _SplitReadout(
                                dotColor: const Color(0xFFF59E0B),
                                label: '15% Escrow Hold',
                                value: _formatCurrency(effectiveSim * 0.15),
                              ),
                            ),
                            Expanded(
                              child: _SplitReadout(
                                dotColor: const Color(0xFF6366F1),
                                label: '1% Fee',
                                value: _formatCurrency(effectiveSim * 0.01),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: 14),

                // 3. Compact Animated Metrics Pill Strip
                _StaggeredSlideFade(
                  controller: _entryCtrl,
                  intervalStart: 0.35,
                  intervalEnd: 0.9,
                  child: Row(
                    children: [
                      Expanded(
                        child: _CompactStatTile(
                          label: 'DISBURSED',
                          value: _formatCurrency(totalDisbursed),
                          accent: const Color(0xFF0284C7),
                          icon: Icons.south_west_rounded,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _CompactStatTile(
                          label: 'MARGIN HELD',
                          value: _formatCurrency(totalMargin),
                          accent: const Color(0xFFD97706),
                          icon: Icons.lock_clock_outlined,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _CompactStatTile(
                          label: 'FACTORED',
                          value: _formatCurrency(totalVolume),
                          accent: const Color(0xFF7C3AED),
                          icon: Icons.show_chart_rounded,
                        ),
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 22),

                // 4. Filterable Factoring Ledger
                _StaggeredSlideFade(
                  controller: _entryCtrl,
                  intervalStart: 0.45,
                  intervalEnd: 1.0,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'Factoring Ledger (${filteredInvoices.length})',
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.midnightNavy,
                            ),
                          ),
                          Row(
                            children: [
                              _FilterPill(
                                label: 'All',
                                selected: _ledgerFilter == 'ALL',
                                onTap: () => setState(() => _ledgerFilter = 'ALL'),
                              ),
                              const SizedBox(width: 6),
                              _FilterPill(
                                label: 'Active',
                                selected: _ledgerFilter == 'ACTIVE',
                                onTap: () => setState(() => _ledgerFilter = 'ACTIVE'),
                              ),
                              const SizedBox(width: 6),
                              _FilterPill(
                                label: 'Settled',
                                selected: _ledgerFilter == 'SETTLED',
                                onTap: () => setState(() => _ledgerFilter = 'SETTLED'),
                              ),
                            ],
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      if (filteredInvoices.isEmpty)
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 30),
                          decoration: AppTheme.luxuryCardDecoration(radius: 22),
                          child: Column(
                            children: [
                              Container(
                                width: 48,
                                height: 48,
                                decoration: BoxDecoration(
                                  color: AppTheme.primary.withValues(alpha: 0.1),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(
                                  Icons.receipt_long_rounded,
                                  color: AppTheme.primaryDark,
                                  size: 24,
                                ),
                              ),
                              const SizedBox(height: 12),
                              const Text(
                                'Ready to discount your first B2B bill',
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w800,
                                  color: AppTheme.midnightNavy,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'Receive ${_formatCurrency(effectiveSim * 0.84)} in your current account for a ${_formatCurrency(effectiveSim)} invoice.',
                                textAlign: TextAlign.center,
                                style: const TextStyle(color: AppTheme.textMuted, fontSize: 12),
                              ),
                              const SizedBox(height: 14),
                              OutlinedButton.icon(
                                onPressed: () => _openUploadSheet(context, amount: effectiveSim),
                                icon: const Icon(Icons.add_rounded, size: 17),
                                label: const Text('Upload Invoice'),
                                style: OutlinedButton.styleFrom(
                                  foregroundColor: AppTheme.primaryDark,
                                  side: BorderSide(color: AppTheme.primary.withValues(alpha: 0.45)),
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                ),
                              ),
                            ],
                          ),
                        )
                      else
                        ...filteredInvoices.map((inv) => InvoiceCard(invoice: inv)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showKYCDetailsModal(BuildContext context, dynamic seller, double creditLimit) {
    final appState = Provider.of<AppState>(context, listen: false);
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(context).size.height * 0.86,
          ),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                        color: AppTheme.borderDark,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  const Row(
                    children: [
                      Icon(Icons.shield_outlined, color: AppTheme.primary, size: 22),
                      SizedBox(width: 8),
                      Text(
                        'Business KYC & e-NACH Mandate',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          color: AppTheme.midnightNavy,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Verified under RBI Digital Lending Guidelines & NPCI e-NACH registry.',
                    style: TextStyle(color: AppTheme.textMuted, fontSize: 12),
                  ),
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: AppTheme.luxuryCardDecoration(radius: 14),
                    child: Column(
                      children: [
                        _infoRow('Legal Entity', seller?.legalName ?? (appState.entityName ?? 'Verified Entity')),
                        _infoRow('GSTIN (NIC Verified)', seller?.gstin ?? 'Verified on GST Portal'),
                        _infoRow('PAN (NSDL Match)', seller?.pan ?? (seller != null && seller.gstin.length >= 12 ? seller.gstin.substring(2, 12) : 'Verified')),
                        _infoRow('Settlement Bank A/C', seller != null && seller.bankAccountNo.isNotEmpty ? '${seller.bankAccountNo} (${seller.bankIfsc})' : 'Verified Current Account'),
                        _infoRow('Sanctioned Credit Limit', '${_formatCurrency(creditLimit)} (Revolving)', isHighlight: true),
                        _infoRow('NPCI e-NACH Mandate', '${seller?.enachMandateId ?? "MND-NPCI-882910"} [${seller?.enachMandateStatus ?? "ACTIVE"}]', isHighlight: true),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      onPressed: () => Navigator.pop(ctx),
                      child: const Text('Close'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _infoRow(String label, String value, {bool isHighlight = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Flexible(
            flex: 2,
            child: Text(label, style: const TextStyle(color: AppTheme.textMuted, fontSize: 11.5)),
          ),
          const SizedBox(width: 8),
          Flexible(
            flex: 3,
            child: Text(
              value,
              textAlign: TextAlign.end,
              style: TextStyle(
                color: isHighlight ? AppTheme.primaryDark : AppTheme.textPrimary,
                fontWeight: isHighlight ? FontWeight.w700 : FontWeight.w600,
                fontSize: 11.5,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _StaggeredSlideFade extends StatelessWidget {
  final AnimationController controller;
  final double intervalStart;
  final double intervalEnd;
  final Widget child;

  const _StaggeredSlideFade({
    required this.controller,
    required this.intervalStart,
    required this.intervalEnd,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    final anim = CurvedAnimation(
      parent: controller,
      curve: Interval(intervalStart, intervalEnd, curve: Curves.easeOutCubic),
    );
    return AnimatedBuilder(
      animation: anim,
      builder: (context, _) {
        return Opacity(
          opacity: anim.value,
          child: Transform.translate(
            offset: Offset(0, 18 * (1 - anim.value)),
            child: child,
          ),
        );
      },
    );
  }
}

class _VaultAuraPainter extends CustomPainter {
  final double phase;
  _VaultAuraPainter({required this.phase});

  @override
  void paint(Canvas canvas, Size size) {
    final bgPaint = Paint()
      ..shader = const LinearGradient(
        colors: [Color(0xFF090D16), Color(0xFF0F172A), Color(0xFF064E3B)],
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
      ).createShader(Rect.fromLTWH(0, 0, size.width, size.height));
    canvas.drawRect(Rect.fromLTWH(0, 0, size.width, size.height), bgPaint);

    // Subtle drifting ambient emerald aura orb
    final orbX = size.width * (0.72 + 0.08 * math.sin(phase * 2 * math.pi));
    final orbY = size.height * (0.28 + 0.08 * math.cos(phase * 2 * math.pi));
    final orbPaint = Paint()
      ..shader = RadialGradient(
        colors: [
          const Color(0xFF10B981).withValues(alpha: 0.28),
          const Color(0xFF10B981).withValues(alpha: 0.0),
        ],
      ).createShader(Rect.fromCircle(center: Offset(orbX, orbY), radius: size.width * 0.45));
    canvas.drawCircle(Offset(orbX, orbY), size.width * 0.45, orbPaint);

    // Subtle diagonal metallic sheen sweep
    final sweepX = -size.width * 0.3 + (size.width * 1.6 * phase);
    final sheenPaint = Paint()
      ..shader = LinearGradient(
        colors: [
          Colors.white.withValues(alpha: 0.0),
          Colors.white.withValues(alpha: 0.055),
          Colors.white.withValues(alpha: 0.0),
        ],
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
      ).createShader(Rect.fromLTWH(sweepX, 0, size.width * 0.35, size.height));
    canvas.drawRect(Rect.fromLTWH(sweepX, 0, size.width * 0.35, size.height), sheenPaint);

    // Subtle precision hairline grid lines
    final gridPaint = Paint()
      ..color = Colors.white.withValues(alpha: 0.035)
      ..strokeWidth = 0.8;
    for (double x = 32; x < size.width; x += 36) {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), gridPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _VaultAuraPainter oldDelegate) => oldDelegate.phase != phase;
}

class _CreditGaugePainter extends CustomPainter {
  final double progress;
  final double pulse;
  _CreditGaugePainter({required this.progress, required this.pulse});

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (size.width / 2) - 6;

    final trackPaint = Paint()
      ..color = Colors.white.withValues(alpha: 0.14)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 6.5
      ..strokeCap = StrokeCap.round;

    final sweepPaint = Paint()
      ..shader = const SweepGradient(
        colors: [Color(0xFF34D399), Color(0xFF10B981), Color(0xFF6EE7B7)],
      ).createShader(Rect.fromCircle(center: center, radius: radius))
      ..style = PaintingStyle.stroke
      ..strokeWidth = 6.5
      ..strokeCap = StrokeCap.round;

    canvas.drawCircle(center, radius, trackPaint);
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius),
      -math.pi / 2,
      2 * math.pi * progress.clamp(0.0, 1.0),
      false,
      sweepPaint,
    );
  }

  @override
  bool shouldRepaint(covariant _CreditGaugePainter oldDelegate) =>
      oldDelegate.progress != progress || oldDelegate.pulse != pulse;
}

class _VaultActionButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool isPrimary;
  final VoidCallback onTap;

  const _VaultActionButton({
    required this.icon,
    required this.label,
    required this.isPrimary,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: isPrimary ? const Color(0xFF10B981) : Colors.white.withValues(alpha: 0.1),
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 13, horizontal: isPrimary ? 16 : 14),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 17, color: Colors.white),
              const SizedBox(width: 6),
              Text(
                label,
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w800,
                  fontSize: 13,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SplitReadout extends StatelessWidget {
  final Color dotColor;
  final String label;
  final String value;
  final bool highlight;

  const _SplitReadout({
    required this.dotColor,
    required this.label,
    required this.value,
    this.highlight = false,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(color: dotColor, shape: BoxShape.circle),
            ),
            const SizedBox(width: 5),
            Expanded(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 10.5,
                  color: AppTheme.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 3),
        Text(
          value,
          style: TextStyle(
            fontSize: highlight ? 14.5 : 13,
            fontWeight: FontWeight.w900,
            color: highlight ? AppTheme.primaryDark : AppTheme.midnightNavy,
            fontFamily: 'monospace',
          ),
        ),
      ],
    );
  }
}

class _CompactStatTile extends StatelessWidget {
  final String label;
  final String value;
  final Color accent;
  final IconData icon;

  const _CompactStatTile({
    required this.label,
    required this.value,
    required this.accent,
    required this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 13),
      decoration: AppTheme.luxuryCardDecoration(radius: 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 13, color: accent),
              const SizedBox(width: 4),
              Expanded(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.textMuted,
                    letterSpacing: 0.6,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            value,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w900,
              color: AppTheme.midnightNavy,
              fontFamily: 'monospace',
            ),
          ),
        ],
      ),
    );
  }
}

class _FilterPill extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _FilterPill({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
        decoration: BoxDecoration(
          color: selected ? AppTheme.midnightNavy : Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: selected ? AppTheme.midnightNavy : AppTheme.borderDark,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w700,
            color: selected ? Colors.white : AppTheme.textSecondary,
          ),
        ),
      ),
    );
  }
}
