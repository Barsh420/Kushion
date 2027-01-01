; Kushion installer. Built by installer/build.js. Installs for the current user, so no administrator prompt.
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!include "Win\COM.nsh"
!include "Win\Propkey.nsh"

!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\Kushion"
!define ALLUNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall"
!define SOUNDS "AppEvents\Schemes\Apps\Kushion"
!define APP_ID "Kushion.Desktop" ; same as APP_ID in desktop\main.js
!define LABELS "AppEvents\EventLabels"

Name "Kushion"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Kushion"
InstallDirRegKey HKCU "${UNINST}" "InstallLocation"
RequestExecutionLevel user
BrandingText "Kushion ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Kushion"
VIAddVersionKey "CompanyName" "Kushion"
VIAddVersionKey "FileDescription" "Kushion Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Kushion"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\Kushion.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Start Kushion"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_COMPONENTS
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; Ask a running Kushion to save and close, then wait until its program file is free.
!macro CloseKushion un
Function ${un}CloseKushion
  ${IfNot} ${FileExists} "$INSTDIR\Kushion.exe"
    Return
  ${EndIf}
  retry:
  ; A different Kushion app (packed as app.asar) does not know --quit and would open a window instead.
  ${IfNot} ${FileExists} "$INSTDIR\resources\app.asar"
    ExecWait '"$INSTDIR\Kushion.exe" --quit'
  ${EndIf}
  StrCpy $1 0
  ${Do}
    ClearErrors
    FileOpen $0 "$INSTDIR\Kushion.exe" a
    ${IfNot} ${Errors}
      FileClose $0
      Return
    ${EndIf}
    Sleep 250
    IntOp $1 $1 + 1
  ${LoopUntil} $1 > 40
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Kushion is still open. Close it, then choose Retry." /SD IDCANCEL IDRETRY retry
  Abort
FunctionEnd
!macroend
!insertmacro CloseKushion ""
!insertmacro CloseKushion "un."

; Create a shortcut that carries Kushion's app identity, so Windows groups and pins it with the app window.
!macro AppShortcut link
  CreateShortCut "${link}" "$INSTDIR\Kushion.exe"
  Push "${link}"
  Call TagShortcut
!macroend
Function TagShortcut
  Exch $5
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
  ${If} $0 P<> 0
    ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
    ${If} $1 P<> 0
      ${IPersistFile::Load} $1 '("$5",2)'
      ${IUnknown::QueryInterface} $0 '("${IID_IPropertyStore}",.r2)'
      ${If} $2 P<> 0
        System::Call '*${SYSSTRUCT_PROPERTYKEY}(${PKEY_AppUserModel_ID})p.r3'
        System::Call '*(&w64 "${APP_ID}")p.r6'
        System::Call '*${SYSSTRUCT_PROPVARIANT}(${VT_LPWSTR},,&i4 r6)p.r4'
        ${IPropertyStore::SetValue} $2 '($3,$4)'
        ${IPropertyStore::Commit} $2 ""
        ${IPersistFile::Save} $1 '("$5",1)'
        System::Free $3
        System::Free $4
        System::Free $6
        ${IUnknown::Release} $2 ""
      ${EndIf}
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
  Pop $5
FunctionEnd

; One entry in Sound > Sounds > Program Events. A sound the user already chose is kept.
!macro SoundEvent id label
  WriteRegStr HKCU "${LABELS}\Kushion.${id}" "" "${label}"
  WriteRegStr HKCU "${SOUNDS}\Kushion.${id}\.Default" "" ""
  ClearErrors
  ReadRegStr $0 HKCU "${SOUNDS}\Kushion.${id}\.Current" ""
  ${If} ${Errors}
    WriteRegStr HKCU "${SOUNDS}\Kushion.${id}\.Current" "" ""
  ${EndIf}
!macroend

; Takes an uninstall command. If its folder holds both this app and another app's app.asar, clears it and returns "cleared".
Function MixedFolder
  Exch $3
  Push $4
  Push $5
  StrCpy $4 $3 1
  ${If} $4 == '"'
    StrCpy $3 $3 "" 1
  ${EndIf}
  ; Cut at the first ".exe", then at the last backslash before it.
  StrCpy $5 0
  ${Do}
    StrCpy $4 $3 4 $5
    ${If} $4 == ""
    ${OrIf} $4 == ".exe"
      ${Break}
    ${EndIf}
    IntOp $5 $5 + 1
  ${Loop}
  StrCpy $3 $3 $5
  ${Do}
    StrCpy $4 $3 1 -1
    ${If} $4 == ""
    ${OrIf} $4 == "\"
      ${Break}
    ${EndIf}
    StrCpy $3 $3 -1
  ${Loop}
  StrCpy $4 "other"
  ${If} $3 != ""
  ${AndIf} ${FileExists} "$3resources\app.asar"
  ${AndIf} ${FileExists} "$3resources\app\desktop\main.js"
    StrCpy $5 $INSTDIR
    StrCpy $INSTDIR $3 -1
    Call CloseKushion
    !include "${FILELIST}"
    Delete "$INSTDIR\resources\app.asar"
    RMDir /r "$INSTDIR\resources\app.asar.unpacked"
    Delete "$INSTDIR\resources\app-update.yml"
    Delete "$INSTDIR\resources\elevate.exe"
    RMDir /r "$INSTDIR\locales"
    Delete "$INSTDIR\resources\app\runtime\cloudflared.exe"
    RMDir "$INSTDIR\resources\app\runtime"
    RMDir "$INSTDIR\resources\app"
    RMDir "$INSTDIR\resources"
    Delete "$INSTDIR\Uninstall Kushion.exe"
    RMDir "$INSTDIR"
    StrCpy $INSTDIR $5
    Delete "$SMPROGRAMS\Kushion.lnk"
    StrCpy $4 "cleared"
  ${EndIf}
  StrCpy $3 $4
  Pop $5
  Pop $4
  Exch $3
FunctionEnd

; Deal with another app that is also called Kushion. Left alone, its app.asar would load instead of this
; app when it shares the folder, and its shortcuts would keep opening it when it does not.
!macro ScanOther root id
  StrCpy $R1 0
  ${id}_next:
    EnumRegKey $R2 ${root} "${ALLUNINST}" $R1
    StrCmp $R2 "" ${id}_done
    IntOp $R1 $R1 + 1
    StrCmp $R2 "Kushion" ${id}_next
    ReadRegStr $R3 ${root} "${ALLUNINST}\$R2" "DisplayName"
    StrCpy $R4 $R3 8
    ${If} $R3 != "Kushion"
    ${AndIf} $R4 != "Kushion "
      Goto ${id}_next
    ${EndIf}
    ReadRegStr $R5 ${root} "${ALLUNINST}\$R2" "UninstallString"
    StrCpy $R6 $R5 1
    ${If} $R6 == '"'
      StrCpy $R6 $R5 "" 1
    ${Else}
      StrCpy $R6 $R5
    ${EndIf}
    StrLen $R7 "$INSTDIR\"
    StrCpy $R6 $R6 $R7
    ${If} $R6 == "$INSTDIR\"
      ; Same folder: this install replaces it, so drop its old entry.
      DeleteRegKey ${root} "${ALLUNINST}\$R2"
      IntOp $R1 $R1 - 1
      Goto ${id}_next
    ${EndIf}
    ${If} $R5 == ""
      Goto ${id}_next
    ${EndIf}
    MessageBox MB_YESNO|MB_ICONQUESTION "Another app named $\"$R3$\" is already installed. Its shortcuts would open that app instead of this one.$\n$\nRemove it now? (Recommended)" /SD IDNO IDNO ${id}_next
    ; Installer 2.1.18 may have written over that app in place, including its uninstaller. Clear such a folder directly.
    Push $R5
    Call MixedFolder
    Pop $R9
    ${If} $R9 == "cleared"
      DeleteRegKey ${root} "${ALLUNINST}\$R2"
      IntOp $R1 $R1 - 1
      Goto ${id}_next
    ${EndIf}
    ExecWait $R5
    ; Its uninstaller may carry on in the background, so wait for its entry to go.
    StrCpy $R8 0
    ${Do}
      ClearErrors
      ReadRegStr $R9 ${root} "${ALLUNINST}\$R2" "DisplayName"
      ${If} ${Errors}
        IntOp $R1 $R1 - 1
        ${Break}
      ${EndIf}
      Sleep 500
      IntOp $R8 $R8 + 1
    ${LoopUntil} $R8 > 120
    Goto ${id}_next
  ${id}_done:
!macroend
Function ReplaceOther
  !insertmacro ScanOther HKCU user
  SetRegView 64
  !insertmacro ScanOther HKLM pc64
  SetRegView 32
  !insertmacro ScanOther HKLM pc32
  SetRegView default
FunctionEnd

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Kushion needs 64-bit Windows 10 or later." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "Kushion" SecMain
  SectionIn RO
  Call ReplaceOther
  Call CloseKushion
  ${If} ${FileExists} "$INSTDIR\resources\app.asar"
    Delete "$INSTDIR\resources\app.asar"
    ${If} ${FileExists} "$INSTDIR\resources\app.asar"
      MessageBox MB_ICONSTOP "The other Kushion app in this folder could not be replaced. Restart your PC and run this again." /SD IDOK
      Abort
    ${EndIf}
    RMDir /r "$INSTDIR\resources\app.asar.unpacked"
    Delete "$INSTDIR\resources\app-update.yml"
    Delete "$SMPROGRAMS\Kushion.lnk"
  ${EndIf}
  SetOutPath "$INSTDIR"
  ; Remove the previous version's app files. A tunnel left running would lock cloudflared.exe, so close ours first.
  nsExec::Exec `powershell -NoProfile -Command "Get-Process cloudflared -ErrorAction SilentlyContinue | Where-Object { $$_.Path -eq '$INSTDIR\resources\app\runtime\cloudflared.exe' } | Stop-Process -Force"`
  Pop $0
  Delete "$INSTDIR\resources\app\runtime\README.txt"
  RMDir /r "$INSTDIR\resources\app\desktop"
  RMDir /r "$INSTDIR\resources\app\lib"
  RMDir /r "$INSTDIR\resources\app\public"
  File /r "${BUILD}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Kushion.exe"

  SetOutPath "$INSTDIR"
  CreateDirectory "$SMPROGRAMS\Kushion"
  !insertmacro AppShortcut "$SMPROGRAMS\Kushion\Kushion.lnk"
  CreateShortCut "$SMPROGRAMS\Kushion\Install Cloudflare Tunnel.lnk" "$INSTDIR\resources\app\Install Cloudflare Tunnel.bat"

  WriteRegStr HKCU "${SOUNDS}" "" "Kushion"
  ; Unlabelled placeholders written by the old register-sounds.ps1.
  DeleteRegKey HKCU "${SOUNDS}\Notification"
  DeleteRegKey HKCU "${SOUNDS}\Complete"
  !insertmacro SoundEvent "Notification" "Kushion notification"
  !insertmacro SoundEvent "Complete" "Episode finished"

  WriteRegStr HKCU "${UNINST}" "DisplayName" "Kushion"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "Kushion"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\Kushion.exe"
  WriteRegStr HKCU "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall Kushion.exe"'
  WriteRegStr HKCU "${UNINST}" "QuietUninstallString" '"$INSTDIR\Uninstall Kushion.exe" /S'
  WriteRegDWORD HKCU "${UNINST}" "EstimatedSize" ${SIZE_KB}
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
SectionEnd

Section "Desktop shortcut" SecDesktop
  !insertmacro AppShortcut "$DESKTOP\Kushion.lnk"
SectionEnd

Section "un.Kushion" UnMain
  SectionIn RO
  Call un.CloseKushion
  ; Only remove files this installer put here, in case the folder holds anything else.
  !include "${FILELIST}"
  Delete "$INSTDIR\resources\app\runtime\cloudflared.exe"
  RMDir "$INSTDIR\resources\app\runtime"
  RMDir "$INSTDIR\resources\app"
  RMDir "$INSTDIR\resources"
  Delete "$INSTDIR\Uninstall Kushion.exe"
  SetOutPath "$TEMP"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Kushion\Kushion.lnk"
  Delete "$SMPROGRAMS\Kushion\Install Cloudflare Tunnel.lnk"
  RMDir "$SMPROGRAMS\Kushion"
  Delete "$DESKTOP\Kushion.lnk"
  DeleteRegKey HKCU "${SOUNDS}"
  DeleteRegKey HKCU "${LABELS}\Kushion.Notification"
  DeleteRegKey HKCU "${LABELS}\Kushion.Complete"
  DeleteRegKey HKCU "${UNINST}"
SectionEnd

Section /o "un.Delete my profiles, lists and settings" UnData
  RMDir /r "$APPDATA\Kushion"
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain} "The Kushion app, Start menu shortcuts and its entry in Windows Sound settings."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "Put a Kushion shortcut on the desktop."
!insertmacro MUI_FUNCTION_DESCRIPTION_END
!insertmacro MUI_UNFUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${UnMain} "Remove the Kushion app, shortcuts and Sound settings entry."
  !insertmacro MUI_DESCRIPTION_TEXT ${UnData} "Also delete everything Kushion saved for your Windows account. This cannot be undone."
!insertmacro MUI_UNFUNCTION_DESCRIPTION_END
