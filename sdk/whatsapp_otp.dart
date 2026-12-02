/// WhatsApp OTP Service — Flutter / Dart Client SDK
/// Dependency: `http` package (`flutter pub add http`)
///
/// Security Note: In production mobile apps, proxy OTP requests through your
/// own backend so that your API key is never embedded in the client binary.

import 'dart:convert';
import 'package:http/http.dart' as http;

class WhatsAppOtpClient {
  final String baseUrl;
  final String apiKey;

  WhatsAppOtpClient({
    required String baseUrl,
    required this.apiKey,
  }) : baseUrl = baseUrl.replaceAll(RegExp(r'/+$'), '');

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      };

  Future<Map<String, dynamic>> status() async {
    final res = await http.get(Uri.parse('$baseUrl/api/v1/status'), headers: _headers);
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> send(
    String phone, {
    String purpose = 'verification',
    String? appName,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/v1/otp/send'),
      headers: _headers,
      body: jsonEncode({
        'phone': phone,
        'purpose': purpose,
        if (appName != null) 'appName': appName,
      }),
    );
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> verify(
    String phone,
    String otp, {
    String purpose = 'verification',
    String? requestId,
  }) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/v1/otp/verify'),
      headers: _headers,
      body: jsonEncode({
        'phone': phone,
        'otp': otp,
        'purpose': purpose,
        if (requestId != null) 'requestId': requestId,
      }),
    );
    return jsonDecode(res.body) as Map<String, dynamic>;
  }
}
