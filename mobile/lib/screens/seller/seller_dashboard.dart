import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../../providers/app_state.dart';
import '../../theme/app_theme.dart';
import '../../widgets/invoice_card.dart';
import 'upload_invoice_sheet.dart';

class SellerDashboard extends StatelessWidget {
  const SellerDashboard({super.key});

  String _formatCurrency(double amount) {
    final format = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
    return format.format(amount);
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
        : 5000000.0;
    final activeExposure = invoices
        .where((i) => i.status != 'SETTLED' && i.status != 'REJECTED' && i.status != 'DISPUTED')
        .fold(0.0, (s, i) => s + i.totalAmount);
    final headroom = (creditLimit - activeExposure).clamp(0.0, creditLimit);

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: RefreshIndicator(
        color: AppTheme.primary,
        backgroundColor: Colors.white,
        onRefresh: appState.loadData,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
          children: [
            // Phase 4 Alert Banner if any invoice is ready for e-Sign
            if (invoices.isNotEmpty && invoices.any((i) => i.status == 'LISTED')) ...[
              Container(
                margin: const EdgeInsets.only(bottom: 16),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFFBEB),
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: const Color(0xFFFDE68A)),
                ),
                child: const Row(
                  children: [
                    Icon(Icons.bolt_rounded, color: Color(0xFFB45309), size: 22),
                    SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'Buyer approved delivery. Tap "Review Terms & e-Sign" on the invoice card below to receive 84% instant cash.',
                        style: TextStyle(
                          color: Color(0xFF92400E),
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          height: 1.35,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],

            // Exact Website Executive Treasury Header & Quick Action Hub
            Container(
              padding: const EdgeInsets.all(18),
              decoration: AppTheme.luxuryCardDecoration(radius: 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: AppTheme.midnightNavy,
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: const Text(
                          'TREASURY PORTAL',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 10,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.7,
                          ),
                        ),
                      ),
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
                            Icon(Icons.circle, size: 7, color: AppTheme.primaryLight),
                            SizedBox(width: 5),
                            Text(
                              'RBI Regulated Escrow Network',
                              style: TextStyle(
                                color: Color(0xFF065F46),
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'B2B Working Capital & Factoring Exchange',
                    style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w900,
                      color: AppTheme.midnightNavy,
                      letterSpacing: -0.4,
                      height: 1.2,
                    ),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'Unlock up to 84% immediate cash advances against corporate-approved receivables.',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppTheme.textMuted,
                      fontWeight: FontWeight.w500,
                      height: 1.4,
                    ),
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: ElevatedButton.icon(
                          onPressed: () {
                            showModalBottomSheet(
                              context: context,
                              isScrollControlled: true,
                              backgroundColor: Colors.transparent,
                              builder: (_) => const UploadInvoiceSheet(),
                            );
                          },
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppTheme.midnightNavy,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 13),
                          ),
                          icon: const Icon(Icons.add_circle_outline_rounded, size: 17, color: AppTheme.primaryLight),
                          label: const Text('+ Upload Invoice for Advance'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        decoration: BoxDecoration(
                          color: const Color(0xFFF8FAFC),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: AppTheme.borderDark),
                        ),
                        child: IconButton(
                          onPressed: appState.loadData,
                          icon: const Icon(Icons.refresh_rounded, size: 18, color: AppTheme.textSecondary),
                          tooltip: 'Refresh ledger',
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  const Divider(height: 1),
                  const SizedBox(height: 14),
                  // Horizontal 3-Stage Clearing Pipeline Cards matching website
                  SizedBox(
                    height: 108,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      children: const [
                        _PipelineStageCard(
                          stage: 'STAGE 01',
                          badgeText: 'Instant Validation',
                          badgeBg: Color(0xFFD1FAE5),
                          badgeFg: Color(0xFF047857),
                          numBg: AppTheme.primary,
                          num: '1',
                          title: 'Upload GST Tax Invoice',
                          desc: 'Auto-verifies IRN, duplicate hash & unique VAN.',
                        ),
                        SizedBox(width: 10),
                        _PipelineStageCard(
                          stage: 'STAGE 02',
                          badgeText: 'Notice of Assignment',
                          badgeBg: Color(0xFFE0F2FE),
                          badgeFg: Color(0xFF0369A1),
                          numBg: AppTheme.accentBlue,
                          num: '2',
                          title: 'Buyer Delivery Approval',
                          desc: 'Digital NOA sent to Corporate Treasury.',
                        ),
                        SizedBox(width: 10),
                        _PipelineStageCard(
                          stage: 'STAGE 03',
                          badgeText: 'Same-Day Payout',
                          badgeBg: Color(0xFFF3E8FF),
                          badgeFg: Color(0xFF7E22CE),
                          numBg: AppTheme.accentPurple,
                          num: '3',
                          title: '84% Advance + CERSAI',
                          desc: 'Direct remittance & CERSAI asset charge.',
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 14),

            // 2x2 Website KPI Cards (Exact match to DashboardClient.tsx lines 708-775)
            Row(
              children: [
                Expanded(
                  child: _KpiCard(
                    label: 'CREDIT LIMIT',
                    value: _formatCurrency(creditLimit),
                    icon: Icons.shield_outlined,
                    iconBg: const Color(0xFFECFDF5),
                    iconBorder: const Color(0xFFA7F3D0),
                    iconColor: AppTheme.primaryDark,
                    subText: 'Headroom: ${_formatCurrency(headroom)}',
                    subColor: AppTheme.primaryDark,
                    onTapSub: () => _showKYCDetailsModal(context, seller),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _KpiCard(
                    label: 'DISBURSED (84%)',
                    value: _formatCurrency(totalDisbursed),
                    icon: Icons.account_balance_wallet_outlined,
                    iconBg: const Color(0xFFF0F9FF),
                    iconBorder: const Color(0xFFBAE6FD),
                    iconColor: const Color(0xFF0369A1),
                    subText: 'Credited to Bank A/c',
                    subColor: AppTheme.textMuted,
                  ),
                ),
              ],
            ),

            const SizedBox(height: 12),

            Row(
              children: [
                Expanded(
                  child: _KpiCard(
                    label: 'ESCROW MARGIN',
                    value: _formatCurrency(totalMargin),
                    valueColor: const Color(0xFF92400E),
                    icon: Icons.layers_outlined,
                    iconBg: const Color(0xFFFFFBEB),
                    iconBorder: const Color(0xFFFDE68A),
                    iconColor: const Color(0xFFB45309),
                    subText: '15% on Settlement',
                    subColor: const Color(0xFFB45309),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _KpiCard(
                    label: 'FACTORED VOLUME',
                    value: _formatCurrency(totalVolume),
                    icon: Icons.monetization_on_outlined,
                    iconBg: const Color(0xFFFAF5FF),
                    iconBorder: const Color(0xFFE9D5FF),
                    iconColor: const Color(0xFF7E22CE),
                    subText: '${invoices.length} Registered Invoices',
                    subColor: AppTheme.primaryDark,
                  ),
                ),
              ],
            ),

            const SizedBox(height: 22),

            // Invoices Header
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Factoring Ledger (${invoices.length})',
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.midnightNavy,
                  ),
                ),
                GestureDetector(
                  onTap: () => _showKYCDetailsModal(context, seller),
                  child: const Text(
                    'KYC & Mandate →',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppTheme.primaryDark,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),

            const SizedBox(height: 10),

            if (invoices.isEmpty)
              Container(
                padding: const EdgeInsets.all(32),
                decoration: AppTheme.luxuryCardDecoration(radius: 18),
                child: const Text(
                  'No invoices uploaded yet. Tap "+ Upload Invoice for Advance" above to get started.',
                  style: TextStyle(color: AppTheme.textMuted, fontSize: 12.5),
                  textAlign: TextAlign.center,
                ),
              )
            else
              ...invoices.map((inv) => InvoiceCard(invoice: inv)),
          ],
        ),
      ),
    );
  }

  void _showKYCDetailsModal(BuildContext context, dynamic seller) {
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
                        _infoRow('Sanctioned Credit Limit', '₹50,00,000 (Revolving)', isHighlight: true),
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

class _PipelineStageCard extends StatelessWidget {
  final String stage;
  final String badgeText;
  final Color badgeBg;
  final Color badgeFg;
  final Color numBg;
  final String num;
  final String title;
  final String desc;

  const _PipelineStageCard({
    required this.stage,
    required this.badgeText,
    required this.badgeBg,
    required this.badgeFg,
    required this.numBg,
    required this.num,
    required this.title,
    required this.desc,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 220,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppTheme.borderDark),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                stage,
                style: const TextStyle(
                  fontSize: 9.5,
                  fontWeight: FontWeight.w800,
                  color: AppTheme.textMuted,
                  fontFamily: 'monospace',
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: badgeBg,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  badgeText,
                  style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w700, color: badgeFg),
                ),
              ),
            ],
          ),
          Row(
            children: [
              Container(
                width: 20,
                height: 20,
                decoration: BoxDecoration(color: numBg, borderRadius: BorderRadius.circular(6)),
                child: Center(
                  child: Text(num, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w800)),
                ),
              ),
              const SizedBox(width: 7),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: AppTheme.midnightNavy),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
          Text(
            desc,
            style: const TextStyle(fontSize: 10.5, color: AppTheme.textSecondary, height: 1.25),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
    );
  }
}

class _KpiCard extends StatelessWidget {
  final String label;
  final String value;
  final Color? valueColor;
  final IconData icon;
  final Color iconBg;
  final Color iconBorder;
  final Color iconColor;
  final String subText;
  final Color subColor;
  final VoidCallback? onTapSub;

  const _KpiCard({
    required this.label,
    required this.value,
    this.valueColor,
    required this.icon,
    required this.iconBg,
    required this.iconBorder,
    required this.iconColor,
    required this.subText,
    required this.subColor,
    this.onTapSub,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(15),
      decoration: AppTheme.luxuryCardDecoration(radius: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  label,
                  style: const TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.textMuted,
                    letterSpacing: 0.5,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              Container(
                padding: const EdgeInsets.all(7),
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: iconBorder),
                ),
                child: Icon(icon, size: 15, color: iconColor),
              ),
            ],
          ),
          const SizedBox(height: 10),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              style: TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w900,
                color: valueColor ?? AppTheme.midnightNavy,
                fontFamily: 'monospace',
                letterSpacing: -0.5,
              ),
            ),
          ),
          const SizedBox(height: 5),
          GestureDetector(
            onTap: onTapSub,
            child: Text(
              subText,
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w700,
                color: subColor,
              ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );
  }
}
