"""
WhatsApp OTP Service — Zero-Dependency Python Client SDK
Works in: Django, FastAPI, Flask, Scripts (Python 3.8+, no pip install required)

Usage:
    from whatsapp_otp import WhatsAppOtpClient

    otp = WhatsAppOtpClient(
        base_url="https://your-otp-system.vercel.app",
        api_key="otp_live_...",
    )
    sent = otp.send("YOUR_PHONE_NUMBER", purpose="login")
    check = otp.verify("YOUR_PHONE_NUMBER", "USER_ENTERED_OTP", purpose="login")
    if check.get("verified"):
        print("Verified!")
"""

import json
import urllib.error
import urllib.request
from typing import Any, Dict, Optional


class WhatsAppOtpClient:
    def __init__(self, base_url: str, api_key: str, timeout: int = 20):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key.strip()
        self.timeout = timeout

    def _request(
        self, path: str, method: str = "GET", payload: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        url = f"{self.base_url}{path}"
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={
                "Content-Type": "application/json",
                "x-api-key": self.api_key,
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                body["httpStatus"] = resp.status
                return body
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8", errors="replace")
            try:
                body = json.loads(raw)
            except Exception:
                body = {"ok": False, "error": raw}
            body["httpStatus"] = e.code
            return body

    def status(self) -> Dict[str, Any]:
        return self._request("/api/v1/status", "GET")

    def send(
        self,
        phone: str,
        purpose: str = "verification",
        app_name: Optional[str] = None,
        custom_message: Optional[str] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {"phone": phone, "purpose": purpose}
        if app_name:
            payload["appName"] = app_name
        if custom_message:
            payload["customMessage"] = custom_message
        return self._request("/api/v1/otp/send", "POST", payload)

    def verify(
        self,
        phone: str,
        otp: str,
        purpose: str = "verification",
        request_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {"phone": phone, "otp": otp, "purpose": purpose}
        if request_id:
            payload["requestId"] = request_id
        return self._request("/api/v1/otp/verify", "POST", payload)
