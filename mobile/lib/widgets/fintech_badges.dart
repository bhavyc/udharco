import 'package:flutter/material.dart';
import '../theme/app_theme.dart';

class StatusPill extends StatelessWidget {
  final String status;

  const StatusPill({super.key, required this.status});

  @override
  Widget build(BuildContext context) {
    Color bg;
    Color fg;
    IconData icon;
    String label;

    switch (status) {
      case 'UPLOADED':
        bg = const Color(0xFFFEF3C7);
        fg = const Color(0xFFB45309);
        icon = Icons.upload_file_rounded;
        label = 'UPLOADED';
        break;
      case 'VERIFIED':
        bg = const Color(0xFFDBEAFE);
        fg = const Color(0xFF1D4ED8);
        icon = Icons.verified_user_rounded;
        label = 'VERIFIED';
        break;
      case 'ANCHOR_CONFIRMED':
        bg = const Color(0xFFE0E7FF);
        fg = const Color(0xFF4338CA);
        icon = Icons.fact_check_rounded;
        label = 'BUYER APPROVED';
        break;
      case 'LISTED':
        bg = const Color(0xFFF3E8FF);
        fg = const Color(0xFF7E22CE);
        icon = Icons.storefront_rounded;
        label = 'READY FOR e-SIGN';
        break;
      case 'AWAITING_REMITTANCE':
        bg = const Color(0xFFFEF3C7);
        fg = const Color(0xFFB45309);
        icon = Icons.hourglass_top_rounded;
        label = 'AWAITING BANK';
        break;
      case 'FUNDED':
        bg = const Color(0xFFD1FAE5);
        fg = const Color(0xFF047857);
        icon = Icons.check_circle_rounded;
        label = 'CASH DISBURSED';
        break;
      case 'SETTLED':
        bg = const Color(0xFF047857);
        fg = Colors.white;
        icon = Icons.done_all_rounded;
        label = 'SETTLED';
        break;
      case 'DEFAULTED':
      case 'DISPUTED':
      case 'REJECTED':
      case 'REJECTED_TIMEOUT':
        bg = const Color(0xFFFFE4E6);
        fg = const Color(0xFFBE123C);
        icon = Icons.warning_amber_rounded;
        label = status.replaceAll('_', ' ');
        break;
      default:
        bg = const Color(0xFFF1F5F9);
        fg = AppTheme.textSecondary;
        icon = Icons.info_outline_rounded;
        label = status.replaceAll('_', ' ');
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: fg.withValues(alpha: 0.22), width: 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: fg),
          const SizedBox(width: 5),
          Text(
            label,
            style: TextStyle(
              color: fg,
              fontSize: 10,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.4,
            ),
          ),
        ],
      ),
    );
  }
}

class FintechChip extends StatelessWidget {
  final String label;
  final IconData icon;
  final Color color;

  const FintechChip({
    super.key,
    required this.label,
    required this.icon,
    this.color = AppTheme.primary,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: color.withValues(alpha: 0.22), width: 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: color),
          const SizedBox(width: 5),
          Text(
            label,
            style: TextStyle(
              color: color,
              fontSize: 10,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.2,
            ),
          ),
        ],
      ),
    );
  }
}
