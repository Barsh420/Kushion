@echo off
setlocal
title Kushion
cd /d "%~dp0"
set "NODE_EXE=%~dp0runtime\node.exe"
if exist "%NODE_EXE%" goto run
where node >nul 2>nul
if errorlevel 1 goto nonode
set "NODE_EXE=node"
:run
echo Checking for an older Kushion process on the configured port...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\stop.ps1" -ForRestart
if errorlevel 1 (
  echo.
  echo Could not safely clear the Kushion port. See the process details above.
  echo Close that application or use Stop Kushion.bat, then try again.
  pause
  exit /b 1
)
echo Starting Kushion 2.1.11...
"%NODE_EXE%" server.js %*
set "RC=%errorlevel%"
if not "%RC%"=="0" (
  echo.
  echo Kushion could not start. The server printed the reason above.
)
echo.
echo Kushion has stopped.
pause
exit /b %RC%
:nonode
echo.
echo Node.js could not be found. The runtime folder is missing node.exe.
echo Unzip the complete Kushion download again, or install Node.js LTS from https://nodejs.org.
echo.
pause
exit /b 1
