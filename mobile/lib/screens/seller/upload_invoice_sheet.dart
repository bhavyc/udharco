import 'dart:math';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../../providers/app_state.dart';
import '../../services/api_service.dart';
import '../../theme/app_theme.dart';

class UploadInvoiceSheet extends StatefulWidget {
  final double? initialAmount;
  const UploadInvoiceSheet({super.key, this.initialAmount});

  @override
  State<UploadInvoiceSheet> createState() => _UploadInvoiceSheetState();
}

class _UploadInvoiceSheetState extends State<UploadInvoiceSheet> {
  final _formKey = GlobalKey<FormState>();
  String? _selectedAnchorId;
  bool _isNewBuyer = false;
  bool _verifyingGst = false;

  final _invoiceNumCtrl = TextEditingController(text: 'INV/2026/1088');
  late final TextEditingController _amountCtrl = TextEditingController(
    text: (widget.initialAmount ?? 250000).toStringAsFixed(0),
  );
  final _fyCtrl = TextEditingController(text: '2026-27');
  final _irnCtrl = TextEditingController(
    text: 'b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9',
  );
  final _ewayCtrl = TextEditingController(text: '281098442109');
  final _poCtrl = TextEditingController(text: 'PO-TM-2026-8812');
  final _docUrlCtrl = TextEditingController(text: 'local-upload://Tax_Invoice_2026.pdf');

  // Vendor-Push New Buyer fields
  final _buyerGstCtrl = TextEditingController();
  final _buyerNameCtrl = TextEditingController();
  final _buyerEmailCtrl = TextEditingController();
  final _buyerPersonCtrl = TextEditingController();
  final _buyerPhoneCtrl = TextEditingController();

  int _tenureDays = 90;
  static const String _pricingModel = 'NET_DISBURSED';

  double get _amount => double.tryParse(_amountCtrl.text.replaceAll(',', '')) ?? 0.0;
  double get _marginHold => _amount * 0.15;
  double get _platformFee => _amount * 0.01;
  double get _netDisbursed => _amount * 0.84;

  void _generateRandomIRN() {
    const chars = '0123456789abcdef';
    final random = Random();
    final irn = List.generate(64, (_) => chars[random.nextInt(chars.length)]).join();
    setState(() {
      _irnCtrl.text = irn;
    });
  }

  Future<void> _lookupBuyerGst() async {
    final gst = _buyerGstCtrl.text.trim().toUpperCase();
    if (gst.length != 15) return;
    setState(() => _verifyingGst = true);
    final res = await ApiService.gstLookup(gst);
    if (!mounted) return;
    setState(() {
      _verifyingGst = false;
      if (res['success'] == true && res['legalName'] != null) {
        _buyerNameCtrl.text = res['legalName'];
      }
    });
  }

  String _formatCurrency(double amount) {
    final format = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
    return format.format(amount);
  }

  @override
  Widget build(BuildContext context) {
    final appState = Provider.of<AppState>(context);
    final sellers = appState.sellers;
    final anchors = appState.anchors;

    if (_selectedAnchorId == null && anchors.isNotEmpty) {
      _selectedAnchorId = anchors.first.id;
    }

    return Center(
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: 620,
          maxHeight: MediaQuery.of(context).size.height * 0.90,
        ),
        child: Container(
          padding: EdgeInsets.only(
            left: 20,
            right: 20,
            top: 14,
            bottom: MediaQuery.of(context).viewInsets.bottom + 20,
          ),
          decoration: const BoxDecoration(
            color: AppTheme.surfaceCard,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          child: Form(
            key: _formKey,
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
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: AppTheme.primary.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppTheme.primary.withValues(alpha: 0.35)),
                        ),
                        child: const Icon(Icons.cloud_upload_rounded, color: AppTheme.primary, size: 20),
                      ),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Text(
                          'Upload & Discount B2B Invoice',
                          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                        ),
                      ),
                      IconButton(
                        onPressed: () => Navigator.pop(context),
                        icon: const Icon(Icons.close_rounded, size: 20, color: AppTheme.textMuted),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  // Existing Buyer vs New Buyer (Vendor-Push) toggle
                  Row(
                    children: [
                      Expanded(
                        child: _ModeChip(
                          label: 'Existing Buyer',
                          selected: !_isNewBuyer,
                          onTap: () => setState(() => _isNewBuyer = false),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _ModeChip(
                          label: '+ Add New Buyer',
                          selected: _isNewBuyer,
                          onTap: () => setState(() => _isNewBuyer = true),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),

                  if (!_isNewBuyer) ...[
                    const Text('CORPORATE BUYER (ANCHOR)', style: _labelStyle),
                    const SizedBox(height: 6),
                    DropdownButtonFormField<String>(
                      value: anchors.any((a) => a.id == _selectedAnchorId) ? _selectedAnchorId : null,
                      isExpanded: true,
                      dropdownColor: AppTheme.surfaceCard,
                      decoration: const InputDecoration(prefixIcon: Icon(Icons.business_rounded)),
                      hint: const Text('Select Corporate Buyer'),
                      items: anchors.map((a) {
                        return DropdownMenuItem(
                          value: a.id,
                          child: Text(
                            '${a.corporateName} (${a.creditRating})',
                            overflow: TextOverflow.ellipsis,
                          ),
                        );
                      }).toList(),
                      onChanged: (val) => setState(() => _selectedAnchorId = val),
                    ),
                  ] else ...[
                    const Text('NEW CORPORATE BUYER (VENDOR-PUSH)', style: _labelStyle),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        Expanded(
                          child: TextFormField(
                            controller: _buyerGstCtrl,
                            textCapitalization: TextCapitalization.characters,
                            maxLength: 15,
                            decoration: const InputDecoration(
                              counterText: '',
                              hintText: '15-char Buyer GSTIN',
                              prefixIcon: Icon(Icons.badge_outlined),
                            ),
                            validator: (v) => _isNewBuyer && (v == null || v.trim().length != 15) ? '15-char GSTIN required' : null,
                          ),
                        ),
                        const SizedBox(width: 8),
                        ElevatedButton(
                          onPressed: _verifyingGst ? null : _lookupBuyerGst,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppTheme.midnightNavy,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 15),
                          ),
                          child: Text(_verifyingGst ? '...' : 'Verify'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TextFormField(
                      controller: _buyerNameCtrl,
                      decoration: const InputDecoration(hintText: 'Corporate Legal Name', prefixIcon: Icon(Icons.apartment_rounded)),
                      validator: (v) => _isNewBuyer && (v == null || v.trim().isEmpty) ? 'Required' : null,
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextFormField(
                            controller: _buyerEmailCtrl,
                            keyboardType: TextInputType.emailAddress,
                            decoration: const InputDecoration(hintText: 'AP / Treasury Email'),
                            validator: (v) => _isNewBuyer && (v == null || !v.contains('@')) ? 'Valid email' : null,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextFormField(
                            controller: _buyerPhoneCtrl,
                            keyboardType: TextInputType.phone,
                            decoration: const InputDecoration(hintText: 'Contact Phone'),
                          ),
                        ),
                      ],
                    ),
                  ],
                  const SizedBox(height: 14),

                  // Invoice Number & Amount
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('INVOICE NUMBER', style: _labelStyle),
                            const SizedBox(height: 6),
                            TextFormField(
                              controller: _invoiceNumCtrl,
                              decoration: const InputDecoration(hintText: 'INV/2026/...'),
                              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('INVOICE AMOUNT (₹)', style: _labelStyle),
                            const SizedBox(height: 6),
                            TextFormField(
                              controller: _amountCtrl,
                              keyboardType: TextInputType.number,
                              onChanged: (_) => setState(() {}),
                              decoration: const InputDecoration(prefixText: '₹ '),
                              validator: (v) {
                                final amt = double.tryParse((v ?? '').replaceAll(',', ''));
                                if (amt == null || amt <= 0) return 'Invalid amount';
                                return null;
                              },
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),

                  // Tenure Days & Financial Year
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('TENURE (DAYS)', style: _labelStyle),
                            const SizedBox(height: 6),
                            DropdownButtonFormField<int>(
                              value: _tenureDays,
                              isExpanded: true,
                              dropdownColor: AppTheme.surfaceCard,
                              items: const [
                                DropdownMenuItem(value: 30, child: Text('30 Days')),
                                DropdownMenuItem(value: 60, child: Text('60 Days')),
                                DropdownMenuItem(value: 90, child: Text('90 Days')),
                              ],
                              onChanged: (v) => setState(() => _tenureDays = v ?? 90),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('FINANCIAL YEAR', style: _labelStyle),
                            const SizedBox(height: 6),
                            TextFormField(
                              controller: _fyCtrl,
                              decoration: const InputDecoration(hintText: '2026-27'),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),

                  // PO Number & E-Way Bill
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('PO NUMBER', style: _labelStyle),
                            const SizedBox(height: 6),
                            TextFormField(
                              controller: _poCtrl,
                              decoration: const InputDecoration(hintText: 'PO-2026-...'),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('E-WAY BILL NO.', style: _labelStyle),
                            const SizedBox(height: 6),
                            TextFormField(
                              controller: _ewayCtrl,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(hintText: '12-digit E-Way'),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),

                  // 64-char IRN
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Flexible(
                        child: Text('GSTN 64-CHAR IRN HASH', style: _labelStyle, overflow: TextOverflow.ellipsis),
                      ),
                      TextButton.icon(
                        onPressed: _generateRandomIRN,
                        icon: const Icon(Icons.refresh, size: 14),
                        label: const Text('Auto-Generate', style: TextStyle(fontSize: 11)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  TextFormField(
                    controller: _irnCtrl,
                    style: const TextStyle(fontSize: 12, fontFamily: 'monospace'),
                    decoration: const InputDecoration(
                      prefixIcon: Icon(Icons.fingerprint),
                      hintText: '64-character hexadecimal IRN hash',
                    ),
                  ),
                  const SizedBox(height: 14),

                  // Tax Invoice Document Reference
                  const Text('TAX INVOICE DOCUMENT (PDF / URL)', style: _labelStyle),
                  const SizedBox(height: 6),
                  TextFormField(
                    controller: _docUrlCtrl,
                    style: const TextStyle(fontSize: 12),
                    decoration: const InputDecoration(
                      prefixIcon: Icon(Icons.attach_file_rounded),
                      hintText: 'https://... or local-upload://Tax_Invoice.pdf',
                    ),
                  ),
                  const SizedBox(height: 16),

                  // Live 84/15/1 Breakdown Preview
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: AppTheme.primary.withValues(alpha: 0.08),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppTheme.primary.withValues(alpha: 0.28)),
                    ),
                    child: Column(
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text('Upfront Cash Advance (84%):', style: TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
                            Text(_formatCurrency(_netDisbursed), style: const TextStyle(color: AppTheme.primaryDark, fontWeight: FontWeight.w800, fontSize: 14)),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text('Escrow Margin Reserve (15%):', style: TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
                            Text(_formatCurrency(_marginHold), style: const TextStyle(color: Color(0xFFB45309), fontWeight: FontWeight.w700, fontSize: 12)),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text('Platform Fee (1%):', style: TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
                            Text(_formatCurrency(_platformFee), style: const TextStyle(color: AppTheme.indigo, fontWeight: FontWeight.w700, fontSize: 12)),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 18),

                  // Submit Button
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: () async {
                        if (_formKey.currentState?.validate() ?? false) {
                          final sellerId = sellers.isNotEmpty ? sellers.first.id : '';
                          final anchorId = _selectedAnchorId ?? (anchors.isNotEmpty ? anchors.first.id : '');
                          final dueDate = DateTime.now().add(Duration(days: _tenureDays)).toIso8601String();

                          Map<String, dynamic>? newBuyer;
                          if (_isNewBuyer) {
                            newBuyer = {
                              'gstin': _buyerGstCtrl.text.trim().toUpperCase(),
                              'corporateName': _buyerNameCtrl.text.trim(),
                              'contactEmail': _buyerEmailCtrl.text.trim(),
                              'contactPerson': _buyerPersonCtrl.text.trim(),
                              'contactPhone': _buyerPhoneCtrl.text.trim(),
                            };
                          }

                          final success = await appState.createInvoice(
                            sellerId: sellerId,
                            anchorId: _isNewBuyer ? '' : anchorId,
                            invoiceNumber: _invoiceNumCtrl.text.trim(),
                            totalAmount: _amount,
                            dueDate: dueDate,
                            tenureDays: _tenureDays,
                            financialYear: _fyCtrl.text.trim(),
                            irn: _irnCtrl.text.trim(),
                            pricingModel: _pricingModel,
                            ewayBillNo: _ewayCtrl.text.trim(),
                            poNumber: _poCtrl.text.trim(),
                            newBuyer: newBuyer,
                            invoiceDocumentUrl: _docUrlCtrl.text.trim(),
                            invoiceDocumentName: 'Tax_Invoice.pdf',
                          );

                          if (context.mounted) {
                            Navigator.pop(context);
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                backgroundColor: success ? AppTheme.primaryDark : Colors.red,
                                content: Text(
                                  success
                                      ? 'Invoice uploaded! Notice of Assignment dispatched.'
                                      : (appState.errorMessage ?? 'Failed to upload invoice.'),
                                ),
                              ),
                            );
                          }
                        }
                      },
                      icon: const Icon(Icons.bolt_rounded),
                      label: const Text('Register & Send NOA'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.primary,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 15),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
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

class _ModeChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _ModeChip({required this.label, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(
          color: selected ? AppTheme.midnightNavy : const Color(0xFFF1F5F9),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Center(
          child: Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: selected ? Colors.white : AppTheme.textSecondary,
            ),
          ),
        ),
      ),
    );
  }
}

const _labelStyle = TextStyle(
  fontSize: 10.5,
  fontWeight: FontWeight.w700,
  color: AppTheme.textMuted,
  letterSpacing: 0.7,
);
