import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_state.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/invoice_card.dart';
import 'auth/login_screen.dart';
import 'seller/seller_dashboard.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _currentTabIndex = 0;

  @override
  Widget build(BuildContext context) {
    final appState = Provider.of<AppState>(context);

    if (!appState.isAuthenticated) {
      return const LoginScreen();
    }

    return Scaffold(
      backgroundColor: AppTheme.bgDark,
      appBar: AppBar(
        backgroundColor: Colors.white,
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
                  colors: [AppTheme.indigo, AppTheme.primary],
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
                const Icon(Icons.storefront_rounded, size: 12, color: AppTheme.primaryDark),
                const SizedBox(width: 5),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 115),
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
      body: WebGridBackground(child: _buildBody(appState)),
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
              icon: Icon(Icons.dashboard_outlined, color: AppTheme.textMuted),
              selectedIcon: Icon(Icons.dashboard_rounded, color: AppTheme.primaryDark),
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
              icon: Icon(Icons.settings_outlined, color: AppTheme.textMuted),
              selectedIcon: Icon(Icons.settings_rounded, color: AppTheme.midnightNavy),
              label: 'Settings',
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
      return _buildSettingsTab();
    }
  }

  Widget _buildMyInvoicesTab(AppState appState) {
    final invoices = appState.invoices;
    return RefreshIndicator(
      color: AppTheme.primary,
      backgroundColor: Colors.white,
      onRefresh: appState.loadData,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'My Invoices (${invoices.length})',
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  color: AppTheme.textPrimary,
                ),
              ),
              Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: AppTheme.borderDark),
                ),
                child: IconButton(
                  icon: const Icon(Icons.refresh_rounded, size: 18, color: AppTheme.textSecondary),
                  onPressed: appState.loadData,
                  tooltip: 'Refresh',
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (invoices.isEmpty)
            Container(
              padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 20),
              decoration: AppTheme.luxuryCardDecoration(),
              child: const Column(
                children: [
                  Icon(Icons.receipt_long_outlined, size: 42, color: AppTheme.textMuted),
                  SizedBox(height: 12),
                  Text(
                    'No invoices uploaded yet.',
                    style: TextStyle(
                      color: AppTheme.textPrimary,
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                    ),
                  ),
                  SizedBox(height: 4),
                  Text(
                    'Upload a GST invoice from Treasury to unlock 84% advance.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: AppTheme.textSecondary, fontSize: 12),
                  ),
                ],
              ),
            )
          else
            ...invoices.map((inv) => InvoiceCard(invoice: inv)),
        ],
      ),
    );
  }

  Widget _buildFintechShieldTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text(
          'Factoring & Regulatory Safeguards',
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
        ),
        const SizedBox(height: 4),
        const Text(
          'Governed under the Factoring Regulation Act, 2011 & RBI Digital Lending Directions.',
          style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
        ),
        const SizedBox(height: 16),
        _buildShieldCard(
          icon: Icons.fingerprint_rounded,
          bgColor: const Color(0xFFFEF3C7),
          iconColor: const Color(0xFFB45309),
          title: 'SHA-256 Anti-Fraud Registry',
          subtitle: 'Cryptographic hash prevents double-financing across platforms.',
        ),
        const SizedBox(height: 10),
        _buildShieldCard(
          icon: Icons.qr_code_2_rounded,
          bgColor: const Color(0xFFE0F2FE),
          iconColor: const Color(0xFF0369A1),
          title: '64-Char e-Invoice IRN Verification',
          subtitle: 'Validated in real time via Government IRP portal to guarantee authenticity.',
        ),
        const SizedBox(height: 10),
        _buildShieldCard(
          icon: Icons.verified_user_rounded,
          bgColor: const Color(0xFFECFDF5),
          iconColor: AppTheme.primaryDark,
          title: 'CERSAI Asset Charge Filing',
          subtitle: 'National central registry recording ensures absolute priority of claim.',
        ),
        const SizedBox(height: 10),
        _buildShieldCard(
          icon: Icons.account_balance_rounded,
          bgColor: const Color(0xFFF3E8FF),
          iconColor: const Color(0xFF7E22CE),
          title: 'Per-Invoice VAN Direct Escrow Flow',
          subtitle: 'Zero pooling. NBFC capital routes per-invoice via unique VAN & bank webhook.',
        ),
      ],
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
                    fontWeight: FontWeight.w700,
                    fontSize: 13.5,
                    color: AppTheme.textPrimary,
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

  Widget _buildSettingsTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text(
          'API & Environment Settings',
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppTheme.textPrimary),
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: AppTheme.luxuryCardDecoration(radius: 18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'ACTIVE BACKEND BASE URL',
                style: TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.8,
                  color: AppTheme.textMuted,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                ApiService.baseUrl,
                style: const TextStyle(
                  fontSize: 13.5,
                  fontFamily: 'monospace',
                  color: AppTheme.primaryDark,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 12),
              const Divider(),
              const SizedBox(height: 8),
              const Text(
                'Note: In Android Emulator, localhost is mapped to http://10.0.2.2:8080 / 3000.',
                style: TextStyle(fontSize: 11.5, color: AppTheme.textSecondary),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
