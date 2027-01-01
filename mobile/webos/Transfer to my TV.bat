@echo off
setlocal EnableExtensions
title Kushion - transfer to my LG TV
cd /d "%~dp0"
set "APPID=com.kushion.app"

rem  Installs Kushion on an LG webOS TV that has Developer Mode on. Uses only tools built into Windows 10 and 11.
rem  The TV's address and key are kept next to this file (tv-address.txt and the tv-key folder).

echo.
echo  ===================================================
echo    Kushion - transfer to your LG TV
echo  ===================================================
echo.
echo  On the TV, open the "Developer Mode" app and check that these are ON:
echo     - Dev Mode Status
echo     - Key Server   (needed the first time only)
echo  The TV and this PC must be on the same home network.
echo.

where ssh >nul 2>&1 || goto :nossh
where ssh-keygen >nul 2>&1 || goto :nossh
where curl >nul 2>&1 || goto :nocurl

rem ---------- find the app: a dropped file, or the newest Kushion .ipk next to this file ----------
set "IPK="
if /i "%~x1"==".ipk" set "IPK=%~f1"
if not defined IPK for /f "delims=" %%f in ('dir /b /a-d /od "Kushion*.ipk" "com.kushion.app*.ipk" 2^>nul') do set "IPK=%~dp0%%f"
if not defined IPK goto :noipk
if not exist "%IPK%" goto :noipk
echo  App file:   %IPK%

rem ---------- the TV's address ----------
set "TVIP="
if exist "tv-address.txt" set /p TVIP=<"tv-address.txt"
set "ASKED=0"
:askip
set /a ASKED+=1
if %ASKED% gtr 6 goto :giveup
if defined TVIP echo  TV address: %TVIP%   ^(press Enter to keep it, or type a new one^)
if not defined TVIP echo  Type the TV's IP address, shown in the Developer Mode app. Example: 192.168.1.50
set "NEWIP="
set /p "NEWIP=  IP address: "
if "%NEWIP%"=="" goto :haveip
set "TVIP=%NEWIP: =%"
:haveip
if not defined TVIP goto :askip
echo %TVIP%| findstr /r "^[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*$" >nul
if errorlevel 1 (
  echo  That does not look like an IP address.
  set "TVIP="
  goto :askip
)
>"tv-address.txt" echo %TVIP%

set "KDIR=%~dp0tv-key\%TVIP%"
set "KEY=%KDIR%\webos_key"
set "LOG=%KDIR%\last-install.txt"
if not exist "%KDIR%" mkdir "%KDIR%"
set SSH=ssh -i "%KEY%" -p 9922 -o StrictHostKeyChecking=no -o "UserKnownHostsFile=%KDIR%\known_hosts" -o HostKeyAlgorithms=+ssh-rsa -o PubkeyAcceptedKeyTypes=+ssh-rsa -o ConnectTimeout=10 -o BatchMode=yes prisoner@%TVIP%
if exist "%KEY%" goto :connect

rem ---------- first time: get the TV's key and unlock it with the passphrase ----------
:getkey
echo.
echo  Getting the key from the TV ...
curl -fsS --connect-timeout 10 -o "%KEY%.download" "http://%TVIP%:9991/webos_rsa" 2>nul
if errorlevel 1 goto :nokey
echo  Type the Passphrase shown in the Developer Mode app. Capital letters matter.
set "TRIES=0"
:askpass
set /a TRIES+=1
if %TRIES% gtr 6 goto :giveup
set "PASS="
set /p "PASS=  Passphrase: "
if "%PASS%"=="" goto :askpass
copy /y "%KEY%.download" "%KEY%" >nul
icacls "%KEY%" /inheritance:r /grant:r "%USERNAME%:F" >nul 2>&1
ssh-keygen -p -P "%PASS%" -N "" -f "%KEY%" >nul 2>&1
if errorlevel 1 (
  del /q "%KEY%" >nul 2>&1
  echo  That passphrase did not work. Check it on the TV and try again.
  goto :askpass
)
del /q "%KEY%.download" >nul 2>&1
echo  Key saved. You won't be asked again for this TV.

rem ---------- connect ----------
:connect
echo.
echo  Connecting to the TV at %TVIP% ...
%SSH% "echo ok" >nul 2>"%KDIR%\ssh-error.txt"
if errorlevel 1 goto :noconnect

echo  Sending Kushion to the TV ...
%SSH% "mkdir -p /media/developer/temp && cat > /media/developer/temp/%APPID%.ipk" <"%IPK%"
if errorlevel 1 goto :failcopy

rem ---------- install: the TV's part is at the bottom of this file ----------
echo  Installing. This can take a minute ...
set "ME=%~f0"
set "RS=%TEMP%\kushion-webos-install.sh"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$l=[IO.File]::ReadAllLines($env:ME); $i=[Array]::IndexOf($l,'::TV-SCRIPT::'); [IO.File]::WriteAllText($env:RS, (($l[($i+1)..($l.Length-1)]) -join [char]10) + [char]10)"
if not exist "%RS%" goto :failscript
%SSH% "sh -s -- /media/developer/temp/%APPID%.ipk %APPID%" <"%RS%" >"%LOG%" 2>&1
del /q "%RS%" >nul 2>&1
findstr /c:"KU_OK" "%LOG%" >nul
if errorlevel 1 goto :failinstall

echo.
echo  ===================================================
echo    Done! Kushion is installed and opening on the TV.
echo  ===================================================
echo  To find it later, look at the far right end of the TV's app list.

rem ---------- reset the Developer Mode timer, because LG removes the app when it runs out ----------
set "TOKEN="
for /f "tokens=1,* delims==" %%a in ('findstr /b /c:"KU_TOKEN=" "%LOG%"') do set "TOKEN=%%b"
if not defined TOKEN goto :noextend
curl -fsS --connect-timeout 10 -o "%KDIR%\extend-result.txt" "https://developer.lge.com/secure/ResetDevModeSession.dev?sessionToken=%TOKEN%" >nul 2>&1
findstr /i "success" "%KDIR%\extend-result.txt" >nul 2>&1
if errorlevel 1 goto :noextend
echo  The Developer Mode timer was reset too. Run this file again any time to reset it.
goto :done
:noextend
echo  The Developer Mode timer could not be reset from here.
echo  Open the Developer Mode app on the TV now and then and press "Extend".
goto :done

rem ---------- problems ----------
:giveup
echo.
echo  That is too many tries. Close this window and run the file again.
goto :done
:nossh
echo  This PC doesn't have the Windows SSH client.
echo  Add it in Settings - System - Optional features - "OpenSSH Client", then run this again.
goto :done
:nocurl
echo  curl was not found. It comes with Windows 10 (2018) and newer.
goto :done
:noipk
echo  No Kushion .ipk file found.
echo  Put this file in the same folder as the .ipk, or drag the .ipk onto this file.
goto :done
:nokey
echo.
echo  Could not get the key from the TV at %TVIP%.
echo   - Is the IP address right? The Developer Mode app shows it.
echo   - Is Key Server turned ON in the Developer Mode app?
echo   - Are the TV and this PC on the same network?
goto :done
:noconnect
findstr /i "denied publickey" "%KDIR%\ssh-error.txt" >nul
if errorlevel 1 goto :noreach
echo  The TV has a new key, so the saved one no longer works. Getting the new one.
del /q "%KEY%" "%KDIR%\known_hosts" >nul 2>&1
if defined RETRIED goto :done
set "RETRIED=1"
goto :getkey
:noreach
findstr /i "identification changed" "%KDIR%\ssh-error.txt" >nul
if not errorlevel 1 if not defined RESETHOST (
  set "RESETHOST=1"
  del /q "%KDIR%\known_hosts" >nul 2>&1
  goto :connect
)
echo  Could not connect to the TV:
type "%KDIR%\ssh-error.txt"
echo   - Is the TV on, and is Dev Mode Status ON?
echo   - Has the TV's IP address changed?
goto :done
:failcopy
echo  The app could not be copied to the TV. The TV may be low on storage.
goto :done
:failscript
echo  The install step could not be prepared on this PC.
goto :done
:failinstall
echo.
echo  The TV did not finish installing Kushion. What it said:
echo  ---------------------------------------------------
findstr /v /b /c:"KU_TOKEN=" "%LOG%"
echo  ---------------------------------------------------
echo  Send a picture of this window to get help.
goto :done

:done
echo.
pause
exit /b

rem ===== Everything below runs on the TV. Do not change the next line. =====
::TV-SCRIPT::
ipk="$1"; id="$2"; out=/tmp/kushion-install.$$
# Ask the TV one question, but give up after 8 seconds.
ask() { luna-send-pub -n 1 "$1" "$2" 2>&1 & q=$!; (sleep 8; kill $q) >/dev/null 2>&1 & w=$!; wait $q; kill $w 2>/dev/null; }
# Close an open copy so the new version starts.
ask 'luna://com.webos.applicationManager/dev/closeByAppId' "{\"id\":\"$id\"}" >/dev/null
luna-send-pub -i 'luna://com.webos.appInstallService/dev/install' "{\"id\":\"$id\",\"ipkUrl\":\"$ipk\",\"subscribe\":true}" >"$out" 2>&1 &
pid=$!; n=0; state=timeout
while [ $n -lt 120 ]; do
  sleep 1; n=$((n+1))
  if grep -qi 'fail' "$out" || grep -q '"returnValue" *: *false' "$out"; then state=failed; break; fi
  if grep -qiE '"state" *: *"(installed|success)' "$out"; then state=installed; break; fi
  kill -0 $pid 2>/dev/null || { state=stopped; break; }
done
kill $pid 2>/dev/null
echo "TV install result: $state after $n seconds"
cat "$out"; rm -f "$out" "$ipk"
[ $state = installed ] || exit 1
# Check that the TV really lists it. Some TVs need a moment.
found=; n=0
while [ $n -lt 10 ]; do
  ask 'luna://com.webos.applicationManager/dev/listApps' '{}' | grep -q "$id" && { found=1; break; }
  sleep 1; n=$((n+1))
done
[ "$found" ] || echo "Note: the TV did not list the app when asked."
ask 'luna://com.webos.applicationManager/launch' "{\"id\":\"$id\",\"subscribe\":false,\"params\":{}}"
echo KU_OK
[ -r /var/luna/preferences/devmode_enabled ] && echo "KU_TOKEN=$(head -c 200 /var/luna/preferences/devmode_enabled | tr -cd 'A-Za-z0-9')"
exit 0
