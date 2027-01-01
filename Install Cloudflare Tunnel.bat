@echo off
setlocal
cd /d "%~dp0"
if not exist runtime mkdir runtime
echo Downloading Cloudflare Tunnel (cloudflared) for Windows x64...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile 'runtime\cloudflared.exe'"
if errorlevel 1 (
 echo Download failed. Check your internet connection and try again.
 pause
 exit /b 1
)
echo Cloudflare Tunnel installed. Restart Kushion and start a Watch Party.
pause
