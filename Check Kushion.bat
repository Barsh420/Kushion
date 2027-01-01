@echo off
setlocal
cd /d "%~dp0"
"%~dp0runtime\node.exe" "%~dp0tools\self-check.js"
set "RC=%errorlevel%"
pause
exit /b %RC%
