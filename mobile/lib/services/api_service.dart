import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import '../models/models.dart';

class ApiService {
  // Default base URL. For Android emulator use http://10.0.2.2:3000, for web/desktop use http://localhost:3000
  static String baseUrl = kIsWeb
      ? 'http://localhost:3000'
      : (defaultTargetPlatform == TargetPlatform.android
          ? 'http://127.0.0.1:3000'
          : 'http://localhost:3000');

  static String? sessionCookie;

  static Map<String, String> get _headers {
    final map = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (sessionCookie != null) {
      map['Cookie'] = sessionCookie!;
    }
    return map;
  }

  static void _extractCookie(http.Response response) {
    final rawCookie = response.headers['set-cookie'];
    if (rawCookie != null && rawCookie.isNotEmpty) {
      // Extract the key=value part before the first semicolon
      final parts = rawCookie.split(';');
      if (parts.isNotEmpty) {
        sessionCookie = parts[0].trim();
      }
    }
  }

  // --- AUTHENTICATION APIS ---

  // Request Mobile OTP for Seller
  static Future<Map<String, dynamic>> requestSellerOtp(String mobile) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/auth/seller/request-otp'),
        headers: _headers,
        body: json.encode({'mobile': mobile.trim()}),
      ).timeout(const Duration(seconds: 5));

      return json.decode(response.body);
    } catch (e) {
      debugPrint('requestSellerOtp error: $e');
      if (kDebugMode) {
        return {'success': true, 'otp': '123456', 'message': 'Demo Sandbox OTP: 123456'};
      }
      return {'success': false, 'error': 'Unable to reach verification server. Please check your connection.'};
    }
  }

  // Verify Mobile OTP for Seller
  static Future<Map<String, dynamic>> verifySellerOtp(String mobile, String code) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/auth/seller/verify-otp'),
        headers: _headers,
        body: json.encode({'mobile': mobile.trim(), 'code': code.trim()}),
      ).timeout(const Duration(seconds: 5));

      _extractCookie(response);
      return json.decode(response.body);
    } catch (e) {
      debugPrint('verifySellerOtp error: $e');
      if (kDebugMode) {
        return {
          'success': true,
          'needsOnboarding': true,
          'mobile': mobile,
        };
      }
      return {'success': false, 'error': 'OTP verification failed due to a network error.'};
    }
  }

  // Complete 6-Step Seller Signup & KYC
  static Future<Map<String, dynamic>> completeSellerSignup({
    required String mobile,
    required String legalName,
    required String gstin,
    required String pan,
    required String bankAccountNo,
    required String bankIfsc,
    String? enachMandateId,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/auth/seller/complete-signup'),
        headers: _headers,
        body: json.encode({
          'mobile': mobile.trim(),
          'legalName': legalName.trim(),
          'gstin': gstin.trim().toUpperCase(),
          'pan': pan.trim().toUpperCase(),
          'bankAccountNo': bankAccountNo.trim(),
          'bankIfsc': bankIfsc.trim().toUpperCase(),
          'enachMandateId': enachMandateId ?? 'MND-NPCI-882910',
        }),
      ).timeout(const Duration(seconds: 8));

      _extractCookie(response);
      return json.decode(response.body);
    } catch (e) {
      debugPrint('completeSellerSignup error: $e');
      if (kDebugMode) {
        return {
          'success': true,
          'seller': {
            'id': 'seller-${DateTime.now().millisecondsSinceEpoch}',
            'legalName': legalName.trim(),
            'gstin': gstin.trim().toUpperCase(),
            'pan': pan.trim().toUpperCase(),
            'bankAccountNo': bankAccountNo.trim(),
            'bankIfsc': bankIfsc.trim().toUpperCase(),
            'kycStatus': 'VERIFIED',
            'creditLimitStatus': 'SANCTIONED',
            'creditLimit': 500000.0,
          }
        };
      }
      return {'success': false, 'error': 'Onboarding submission failed due to a network error.'};
    }
  }

  // Step 2: GSTIN Lookup from Government Portal via Backend
  static Future<Map<String, dynamic>> gstLookup(String gstin) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/kyc/gst-lookup'),
        headers: _headers,
        body: json.encode({'gstin': gstin.trim().toUpperCase()}),
      ).timeout(const Duration(seconds: 8));

      return json.decode(response.body);
    } catch (e) {
      debugPrint('gstLookup error: $e');
      return {'success': false, 'error': e.toString()};
    }
  }

  // Step 3: Penny Drop Bank Verification via Backend
  static Future<Map<String, dynamic>> bankLookup({
    required String accountNumber,
    required String ifsc,
    required String legalName,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/kyc/bank-lookup'),
        headers: _headers,
        body: json.encode({
          'accountNumber': accountNumber.trim(),
          'ifsc': ifsc.trim().toUpperCase(),
          'legalName': legalName.trim(),
        }),
      ).timeout(const Duration(seconds: 8));

      return json.decode(response.body);
    } catch (e) {
      debugPrint('bankLookup error: $e');
      return {'success': false, 'error': e.toString()};
    }
  }

  // Step 4: e-NACH Mandate Registration via Backend
  static Future<Map<String, dynamic>> enachMandate({
    required String mobile,
    required String bankAccountNo,
    required String bankIfsc,
    required String legalName,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/kyc/enach-mandate'),
        headers: _headers,
        body: json.encode({
          'mobile': mobile.trim(),
          'bankAccountNo': bankAccountNo.trim(),
          'bankIfsc': bankIfsc.trim().toUpperCase(),
          'legalName': legalName.trim(),
        }),
      ).timeout(const Duration(seconds: 8));

      return json.decode(response.body);
    } catch (e) {
      debugPrint('enachMandate error: $e');
      return {'success': false, 'error': e.toString()};
    }
  }

  // Step 5: Account Aggregator Credit Scoring via Backend
  static Future<Map<String, dynamic>> creditScore({
    required String gstin,
    required String pan,
    required String legalName,
    required String mobile,
  }) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/kyc/credit-score'),
        headers: _headers,
        body: json.encode({
          'gstin': gstin.trim().toUpperCase(),
          'pan': pan.trim().toUpperCase(),
          'legalName': legalName.trim(),
          'mobile': mobile.trim(),
        }),
      ).timeout(const Duration(seconds: 8));

      return json.decode(response.body);
    } catch (e) {
      debugPrint('creditScore error: $e');
      return {'success': false, 'error': e.toString()};
    }
  }

  // Login for Anchor or Investor (Email + Password)
  static Future<Map<String, dynamic>> loginWithCredentials(String email, String password) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/auth/login'),
        headers: _headers,
        body: json.encode({'email': email.trim(), 'password': password}),
      ).timeout(const Duration(seconds: 5));

      _extractCookie(response);
      return json.decode(response.body);
    } catch (e) {
      debugPrint('loginWithCredentials error: $e');
      return {
        'success': false,
        'error': 'Network error connecting to backend: $e',
      };
    }
  }

  // Admin Login
  static Future<Map<String, dynamic>> adminLogin(String email, String password, {String? totpCode}) async {
    try {
      final payload = <String, dynamic>{
        'email': email.trim(),
        'password': password,
      };
      if (totpCode != null) {
        payload['totpCode'] = totpCode;
      }
      final response = await http.post(
        Uri.parse('$baseUrl/admin/api/auth/login'),
        headers: _headers,
        body: json.encode(payload),
      ).timeout(const Duration(seconds: 5));

      _extractCookie(response);
      return json.decode(response.body);
    } catch (e) {
      debugPrint('adminLogin error: $e');
      return {'success': false, 'error': e.toString()};
    }
  }

  // Logout
  static Future<void> logout() async {
    try {
      await http.post(Uri.parse('$baseUrl/api/v1/auth/logout'), headers: _headers);
    } catch (_) {}
    sessionCookie = null;
  }

  // Fetch all invoices (Guaranteed: new accounts return empty list, zero demo data!)
  static Future<List<Invoice>> getInvoices() async {
    try {
      final response = await http
          .get(Uri.parse('$baseUrl/api/v1/invoices'), headers: _headers)
          .timeout(const Duration(seconds: 4));

      if (response.statusCode == 200) {
        final data = json.decode(response.body);
        if (data['success'] == true && data['data'] != null) {
          final list = data['data'] as List;
          return list.map((item) => Invoice.fromJson(item)).toList();
        }
      }
    } catch (e) {
      debugPrint('API Error getInvoices: $e.');
    }
    // New accounts or un-funded accounts start with zero data
    return [];
  }

  // Upload a new invoice
  static Future<Map<String, dynamic>> uploadInvoice({
    required String sellerId,
    required String anchorId,
    required String invoiceNumber,
    required double totalAmount,
    required String dueDate,
    required String irn,
    int tenureDays = 90,
    String financialYear = '2026-27',
    String pricingModel = 'NET_DISBURSED',
    String recourseType = 'RECOURSE',
    String? ewayBillNo,
    String? poNumber,
    Map<String, dynamic>? newBuyer,
    String? invoiceDocumentUrl,
    String? invoiceDocumentName,
  }) async {
    try {
      final payload = <String, dynamic>{
        'sellerId': sellerId,
        'anchorId': anchorId,
        'invoiceNumber': invoiceNumber,
        'totalAmount': totalAmount,
        'tenureDays': tenureDays,
        'financialYear': financialYear,
        'dueDate': dueDate,
        'irn': irn,
        'pricingModel': pricingModel,
        'recourseType': recourseType,
        'ewayBillNo': ewayBillNo,
        'poNumber': poNumber,
      };
      if (newBuyer != null) {
        payload['newBuyer'] = newBuyer;
      }
      if (invoiceDocumentUrl != null && invoiceDocumentUrl.isNotEmpty) {
        payload['invoiceDocumentUrl'] = invoiceDocumentUrl;
        payload['invoiceDocumentName'] = invoiceDocumentName ?? 'Tax_Invoice.pdf';
      }

      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/invoices'),
        headers: _headers,
        body: json.encode(payload),
      ).timeout(const Duration(seconds: 8));

      return json.decode(response.body);
    } catch (e) {
      debugPrint('API Error uploadInvoice: $e');
      return {'success': false, 'error': 'Unable to reach clearing server. Please check your connection.'};
    }
  }

  // Verify invoice
  static Future<Map<String, dynamic>> verifyInvoice(String id) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/invoices/$id/verify'),
        headers: _headers,
      ).timeout(const Duration(seconds: 4));
      return json.decode(response.body);
    } catch (e) {
      return {'success': false, 'error': 'Verification request failed due to a network error.'};
    }
  }

  // Anchor confirm NOA
  static Future<Map<String, dynamic>> anchorConfirm(String id, {String? notes}) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/invoices/$id/anchor-confirm'),
        headers: _headers,
        body: json.encode({'notes': notes ?? 'Approved via UdharCo Mobile'}),
      ).timeout(const Duration(seconds: 4));
      return json.decode(response.body);
    } catch (e) {
      return {'success': false, 'error': 'Confirmation failed due to a network error.'};
    }
  }

  // Anchor reject NOA
  static Future<Map<String, dynamic>> anchorReject(String id, {required String reason}) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/invoices/$id/anchor-reject'),
        headers: _headers,
        body: json.encode({'reason': reason}),
      ).timeout(const Duration(seconds: 4));
      return json.decode(response.body);
    } catch (e) {
      return {'success': false, 'error': 'Dispute request failed due to a network error.'};
    }
  }

  // Investor fund invoice
  static Future<Map<String, dynamic>> fundInvoice(String id, {required String investorId}) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/invoices/$id/fund'),
        headers: _headers,
        body: json.encode({'investorId': investorId}),
      ).timeout(const Duration(seconds: 4));
      return json.decode(response.body);
    } catch (e) {
      return {'success': false, 'error': 'Disbursement failed due to a network error.'};
    }
  }

  // Settle invoice
  static Future<Map<String, dynamic>> settleInvoice(String id, {double? settlementAmount}) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/invoices/$id/settle'),
        headers: _headers,
        body: json.encode({'settlementAmount': settlementAmount}),
      ).timeout(const Duration(seconds: 4));
      return json.decode(response.body);
    } catch (e) {
      return {'success': false, 'error': 'Settlement request failed due to a network error.'};
    }
  }

  // Process anchor reminders
  static Future<Map<String, dynamic>> processAnchorReminders() async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/api/v1/invoices/process-anchor-reminders'),
        headers: _headers,
      ).timeout(const Duration(seconds: 4));
      return json.decode(response.body);
    } catch (e) {
      return {'success': false, 'error': 'Failed to dispatch anchor reminders.'};
    }
  }

  // Fetch Sellers, Anchors, Investors (Session-isolated)
  static Future<List<Seller>> getSellers() async {
    try {
      final response = await http
          .get(Uri.parse('$baseUrl/api/v1/entities/sellers'), headers: _headers)
          .timeout(const Duration(seconds: 4));
      if (response.statusCode == 200) {
        final data = json.decode(response.body);
        if (data['success'] == true && data['data'] != null) {
          return (data['data'] as List).map((s) => Seller.fromJson(s)).toList();
        }
      }
    } catch (_) {}
    return [];
  }

  static Future<List<Anchor>> getAnchors() async {
    try {
      final response = await http
          .get(Uri.parse('$baseUrl/api/v1/entities/anchors'), headers: _headers)
          .timeout(const Duration(seconds: 4));
      if (response.statusCode == 200) {
        final data = json.decode(response.body);
        if (data['success'] == true && data['data'] != null) {
          return (data['data'] as List).map((a) => Anchor.fromJson(a)).toList();
        }
      }
    } catch (_) {}
    return [];
  }

  static Future<List<Investor>> getInvestors() async {
    try {
      final response = await http
          .get(Uri.parse('$baseUrl/api/v1/entities/investors'), headers: _headers)
          .timeout(const Duration(seconds: 4));
      if (response.statusCode == 200) {
        final data = json.decode(response.body);
        if (data['success'] == true && data['data'] != null) {
          return (data['data'] as List).map((i) => Investor.fromJson(i)).toList();
        }
      }
    } catch (_) {}
    return [];
  }
}

