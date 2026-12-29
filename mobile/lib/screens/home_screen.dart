import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_state.dart';
import '../theme/app_theme.dart';
import '../widgets/invoice_card.dart';
import 'auth/login_screen.dart';
import 'seller/seller_dashboard.dart';
import 'seller/upload_invoice_sheet.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _currentTabIndex = 0;
  String _invoiceTabFilter = 'ALL';

  @override
  Widget build(BuildContext context) {
    final appState = Provider.of<AppState>(context);

    if (!appState.isAuthenticated) {
      return const LoginScreen();
    }

    return Scaffold(
      backgroundColor: AppTheme.bgDark,
      appBar: AppBar(
        backgroundColor: Colors.white.withValues(alpha: 0.96),
        titleSpacing: 16,
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Container(height: 1, color: AppTheme.borderDark),
        ),
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 32,
              height: 32,
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF0F172A), AppTheme.primary],
                  begin: Alignment.bottomLeft,
                  end: Alignment.topRight,
                ),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Center(
                child: Text(
                  'U',
                  style: TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w900,
                    fontSize: 16,
                  ),
                ),
              ),
            ),
            const SizedBox(width: 9),
            const Text(
              'UdharCo',
              style: TextStyle(
                fontWeight: FontWeight.w900,
                fontSize: 17,
                letterSpacing: -0.3,
                color: AppTheme.midnightNavy,
              ),
            ),
          ],
        ),
        actions: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
              color: const Color(0xFFECFDF5),
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: const Color(0xFFA7F3D0)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.verified_rounded, size: 12, color: AppTheme.primaryDark),
                const SizedBox(width: 5),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 130),
                  child: Text(
                    appState.entityName ?? 'MSME Seller',
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: AppTheme.primaryDark,
                    ),
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: 'Sign Out',
            onPressed: () => appState.logout(),
            icon: const Icon(Icons.logout_rounded, size: 18, color: AppTheme.accentRed),
          ),
        ],
      ),
      body: WebGridBackground(
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 260),
          switchInCurve: Curves.easeOutCubic,
          switchOutCurve: Curves.easeInCubic,
          transitionBuilder: (child, anim) {
            return FadeTransition(
              opacity: anim,
              child: SlideTransition(
                position: Tween<Offset>(
                  begin: const Offset(0, 0.02),
                  end: Offset.zero,
                ).animate(anim),
                child: child,
              ),
            );
          },
          child: KeyedSubtree(
            key: ValueKey(_currentTabIndex),
            child: _buildBody(appState),
          ),
        ),
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          color: Colors.white,
          border: Border(
            top: BorderSide(color: AppTheme.borderDark, width: 1),
          ),
        ),
        child: NavigationBar(
          height: 64,
          selectedIndex: _currentTabIndex,
          backgroundColor: Colors.white,
          surfaceTintColor: Colors.transparent,
          indicatorColor: const Color(0xFFECFDF5),
          labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
          onDestinationSelected: (index) => setState(() => _currentTabIndex = index),
          destinations: const [
            NavigationDestination(
              icon: Icon(Icons.account_balance_wallet_outlined, color: AppTheme.textMuted),
              selectedIcon: Icon(Icons.account_balance_wallet_rounded, color: AppTheme.primaryDark),
              label: 'Treasury',
            ),
            NavigationDestination(
              icon: Icon(Icons.receipt_long_outlined, color: AppTheme.textMuted),
              selectedIcon: Icon(Icons.receipt_long_rounded, color: AppTheme.primaryDark),
              label: 'Invoices',
            ),
            NavigationDestination(
              icon: Icon(Icons.verified_user_outlined, color: AppTheme.textMuted),
              selectedIcon: Icon(Icons.verified_user_rounded, color: AppTheme.primaryDark),
              label: 'Shield',
            ),
            NavigationDestination(
              icon: Icon(Icons.person_outline_rounded, color: AppTheme.textMuted),
              selectedIcon: Icon(Icons.person_rounded, color: AppTheme.midnightNavy),
              label: 'Account',
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBody(AppState appState) {
    if (_currentTabIndex == 0) {
      return const SellerDashboard();
    } else if (_currentTabIndex == 1) {
      return _buildMyInvoicesTab(appState);
    } else if (_currentTabIndex == 2) {
      return _buildFintechShieldTab();
    } else {
      return _buildAccountTab(appState);
    }
  }

  Widget _buildMyInvoicesTab(AppState appState) {
    final invoices = appState.invoices.where((inv) {
      if (_invoiceTabFilter == 'ACTIVE') {
        return inv.status != 'SETTLED' && inv.status != 'REJECTED' && inv.status != 'DISPUTED';
      }
      if (_invoiceTabFilter == 'SETTLED') {
        return inv.status == 'SETTLED';
      }
      return true;
    }).toList();

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 700),
        child: RefreshIndicator(
          color: AppTheme.primary,
          backgroundColor: Colors.white,
          onRefresh: appState.loadData,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Receivables (${invoices.length})',
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w900,
                      color: AppTheme.midnightNavy,
                    ),
                  ),
                  Row(
                    children: [
                      _TabFilterChip(
                        label: 'All',
                        selected: _invoiceTabFilter == 'ALL',
                        onTap: () => setState(() => _invoiceTabFilter = 'ALL'),
                      ),
                      const SizedBox(width: 6),
                      _TabFilterChip(
                        label: 'Active',
                        selected: _invoiceTabFilter == 'ACTIVE',
                        onTap: () => setState(() => _invoiceTabFilter = 'ACTIVE'),
                      ),
                      const SizedBox(width: 6),
                      _TabFilterChip(
                        label: 'Settled',
                        selected: _invoiceTabFilter == 'SETTLED',
                        onTap: () => setState(() => _invoiceTabFilter = 'SETTLED'),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 14),
              if (invoices.isEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(vertical: 42, horizontal: 20),
                  decoration: AppTheme.luxuryCardDecoration(radius: 22),
                  child: Column(
                    children: [
                      Container(
                        width: 50,
                        height: 50,
                        decoration: BoxDecoration(
                          color: AppTheme.primary.withValues(alpha: 0.1),
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(Icons.receipt_long_rounded, size: 24, color: AppTheme.primaryDark),
                      ),
                      const SizedBox(height: 12),
                      const Text(
                        'No invoices in this view',
                        style: TextStyle(
                          color: AppTheme.midnightNavy,
                          fontWeight: FontWeight.w800,
                          fontSize: 14.5,
                        ),
                      ),
                      const SizedBox(height: 4),
                      const Text(
                        'Upload a GST invoice to unlock 84% same-day advance.',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: AppTheme.textMuted, fontSize: 12),
                      ),
                      const SizedBox(height: 14),
                      ElevatedButton.icon(
                        onPressed: () {
                          showModalBottomSheet(
                            context: context,
                            isScrollControlled: true,
                            backgroundColor: Colors.transparent,
                            builder: (_) => const UploadInvoiceSheet(),
                          );
                        },
                        icon: const Icon(Icons.add_rounded, size: 18),
                        label: const Text('Upload Invoice'),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.primary,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                    ],
                  ),
                )
              else
                ...invoices.map((inv) => InvoiceCard(invoice: inv)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildFintechShieldTab() {
    final safeguards = [
      (
        icon: Icons.fingerprint_rounded,
        bg: const Color(0xFFFEF3C7),
        fg: const Color(0xFFB45309),
        title: 'SHA-256 Anti-Fraud Registry',
        subtitle: 'Cryptographic hash locks every invoice against duplicate financing.',
      ),
      (
        icon: Icons.qr_code_2_rounded,
        bg: const Color(0xFFE0F2FE),
        fg: const Color(0xFF0369A1),
        title: '64-Char e-Invoice IRN Guard',
        subtitle: 'NIC IRP verification prevents fabricated bills and amount tampering.',
      ),
      (
        icon: Icons.verified_user_rounded,
        bg: const Color(0xFFECFDF5),
        fg: AppTheme.primaryDark,
        title: 'CERSAI Priority Filing',
        subtitle: 'Statutory security interest filed upon institutional disbursement.',
      ),
      (
        icon: Icons.account_balance_rounded,
        bg: const Color(0xFFF3E8FF),
        fg: const Color(0xFF7E22CE),
        title: 'Dedicated VAN Escrow Waterfall',
        subtitle: 'Per-invoice virtual escrow routing — zero pooling or manual diversion.',
      ),
    ];

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 700),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF0F172A), Color(0xFF064E3B)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(22),
              ),
              child: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(11),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: const Icon(Icons.security_rounded, color: Color(0xFF34D399), size: 24),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Statutory Clearing Shield',
                          style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          'Factoring Regulation Act, 2011 · Escrow Protected',
                          style: TextStyle(color: Colors.white.withValues(alpha: 0.72), fontSize: 11.5),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            for (int i = 0; i < safeguards.length; i++) ...[
              TweenAnimationBuilder<double>(
                tween: Tween(begin: 0, end: 1),
                duration: Duration(milliseconds: 350 + (i * 110)),
                curve: Curves.easeOutCubic,
                builder: (context, t, child) => Opacity(
                  opacity: t,
                  child: Transform.translate(offset: Offset(0, 14 * (1 - t)), child: child),
                ),
                child: _buildShieldCard(
                  icon: safeguards[i].icon,
                  bgColor: safeguards[i].bg,
                  iconColor: safeguards[i].fg,
                  title: safeguards[i].title,
                  subtitle: safeguards[i].subtitle,
                ),
              ),
              const SizedBox(height: 10),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildShieldCard({
    required IconData icon,
    required Color bgColor,
    required Color iconColor,
    required String title,
    required String subtitle,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: AppTheme.luxuryCardDecoration(radius: 18),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: bgColor,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, color: iconColor, size: 20),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 13.5,
                    color: AppTheme.midnightNavy,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  subtitle,
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppTheme.textSecondary,
                    height: 1.35,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAccountTab(AppState appState) {
    final seller = appState.currentSeller ?? (appState.sellers.isNotEmpty ? appState.sellers.first : null);
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 700),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: AppTheme.luxuryCardDecoration(radius: 22),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 46,
                        height: 46,
                        decoration: BoxDecoration(
                          color: const Color(0xFFECFDF5),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: const Color(0xFFA7F3D0)),
                        ),
                        child: const Icon(Icons.storefront_rounded, color: AppTheme.primaryDark, size: 24),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              seller?.legalName ?? (appState.entityName ?? 'Verified MSME'),
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w900,
                                color: AppTheme.midnightNavy,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              '${appState.userIdentifier ?? "Verified Mobile"} · KYC Verified',
                              style: const TextStyle(fontSize: 12, color: AppTheme.textMuted, fontWeight: FontWeight.w600),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  const Divider(),
                  const SizedBox(height: 10),
                  _AccountRow(label: 'GSTIN', value: seller?.gstin ?? 'Verified'),
                  _AccountRow(label: 'Settlement A/C', value: seller?.bankAccountNo ?? 'Verified Current A/C'),
                  _AccountRow(label: 'IFSC Code', value: seller?.bankIfsc ?? 'Verified'),
                  _AccountRow(
                    label: 'e-NACH Mandate',
                    value: '${seller?.enachMandateId ?? "MND-NPCI-882910"} (${seller?.enachMandateStatus ?? "ACTIVE"})',
                    highlight: true,
                  ),
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: () => appState.logout(),
                      icon: const Icon(Icons.logout_rounded, size: 17, color: AppTheme.accentRed),
                      label: const Text(
                        'Sign Out of Session',
                        style: TextStyle(color: AppTheme.accentRed, fontWeight: FontWeight.w700),
                      ),
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        side: BorderSide(color: AppTheme.accentRed.withValues(alpha: 0.35)),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _TabFilterChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _TabFilterChip({required this.label, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
        decoration: BoxDecoration(
          color: selected ? AppTheme.midnightNavy : Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: selected ? AppTheme.midnightNavy : AppTheme.borderDark),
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

class _AccountRow extends StatelessWidget {
  final String label;
  final String value;
  final bool highlight;

  const _AccountRow({required this.label, required this.value, this.highlight = false});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(fontSize: 12, color: AppTheme.textMuted, fontWeight: FontWeight.w600)),
          Flexible(
            child: Text(
              value,
              textAlign: TextAlign.end,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
                fontFamily: 'monospace',
                color: highlight ? AppTheme.primaryDark : AppTheme.midnightNavy,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
