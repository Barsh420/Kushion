@echo off
setlocal
cd /d "%~dp0"
echo Building the Kushion installer. This needs NSIS 3 and, the first time, an internet connection.
echo It takes several minutes.
"%~dp0runtime\node.exe" "%~dp0installer\build.js"
if errorlevel 1 (
  echo.
  echo The installer was not created. The reason is shown above.
  echo NSIS 3 is free from https://nsis.sourceforge.io/Download
  pause
  exit /b 1
)
echo.
echo Installer created in installer\output.
pause
