@echo off
title Stop WhatsApp OTP Worker
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'start-worker-live\.mjs|whatsapp-worker|serveo\.net' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo WhatsApp OTP Worker stopped.
pause
