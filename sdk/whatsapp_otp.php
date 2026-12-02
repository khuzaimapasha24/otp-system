<?php
/**
 * WhatsApp OTP Service — Zero-Dependency PHP Client SDK
 * Works in: Core PHP, Laravel, CodeIgniter, WordPress
 *
 * Usage:
 *   require_once 'whatsapp_otp.php';
 *   $otp = new WhatsAppOtpClient('https://your-otp-system.vercel.app', 'otp_live_...');
 *   $sent = $otp->send('YOUR_PHONE_NUMBER', 'login');
 *   $check = $otp->verify('YOUR_PHONE_NUMBER', 'USER_ENTERED_OTP', 'login');
 *   if (!empty($check['verified'])) { ... }
 */

class WhatsAppOtpClient
{
    private string $baseUrl;
    private string $apiKey;
    private int $timeout;

    public function __construct(string $baseUrl, string $apiKey, int $timeout = 20)
    {
        $this->baseUrl = rtrim($baseUrl, '/');
        $this->apiKey = trim($apiKey);
        $this->timeout = $timeout;
    }

    private function request(string $path, string $method = 'GET', ?array $payload = null): array
    {
        $ch = curl_init($this->baseUrl . $path);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $this->timeout,
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json',
                'x-api-key: ' . $this->apiKey,
            ],
        ];

        if ($payload !== null) {
            $opts[CURLOPT_POSTFIELDS] = json_encode($payload);
        }

        curl_setopt_array($ch, $opts);
        $raw = curl_exec($ch);
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);

        if ($raw === false) {
            return ['ok' => false, 'httpStatus' => 0, 'error' => $err ?: 'Request failed'];
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            $decoded = ['ok' => false, 'error' => $raw];
        }
        $decoded['httpStatus'] = $httpCode;
        return $decoded;
    }

    public function status(): array
    {
        return $this->request('/api/v1/status', 'GET');
    }

    public function send(string $phone, string $purpose = 'verification', ?string $appName = null): array
    {
        $body = ['phone' => $phone, 'purpose' => $purpose];
        if ($appName !== null) {
            $body['appName'] = $appName;
        }
        return $this->request('/api/v1/otp/send', 'POST', $body);
    }

    public function verify(string $phone, string $otp, string $purpose = 'verification', ?string $requestId = null): array
    {
        $body = ['phone' => $phone, 'otp' => $otp, 'purpose' => $purpose];
        if ($requestId !== null) {
            $body['requestId'] = $requestId;
        }
        return $this->request('/api/v1/otp/verify', 'POST', $body);
    }
}
