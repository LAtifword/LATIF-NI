Unicode true
!include "MUI2.nsh"

!define PRODUCT "LATIF Proposal Studio"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\LATIFProposalStudio"
Name "${PRODUCT} ${VERSION}"
OutFile "build\LATIF-Proposal-Studio-${VERSION}-Windows-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\LATIF Proposal Studio"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${PRODUCT}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "LATIF"
VIAddVersionKey "FileDescription" "LATIF Proposal Studio Windows Setup"

!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION OpenStudio
!define MUI_FINISHPAGE_RUN_TEXT "Open LATIF Proposal Studio"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function OpenStudio
  ExecShell "open" "$INSTDIR\Studio.html"
FunctionEnd

Section "Install"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File "build\payload\Studio.html"
  File "build\payload\Afterlight.lmf.html"
  File "build\payload\Afterlight-Proposal.pdf"
  File "build\payload\THIRD-PARTY-NOTICES.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\LATIF Proposal Studio"
  CreateShortCut "$SMPROGRAMS\LATIF Proposal Studio\LATIF Proposal Studio.lnk" "$INSTDIR\Studio.html"
  CreateShortCut "$SMPROGRAMS\LATIF Proposal Studio\Afterlight Interactive Proposal.lnk" "$INSTDIR\Afterlight.lmf.html"
  CreateShortCut "$SMPROGRAMS\LATIF Proposal Studio\Afterlight PDF.lnk" "$INSTDIR\Afterlight-Proposal.pdf"

  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${PRODUCT}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "LATIF"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\LATIF Proposal Studio\LATIF Proposal Studio.lnk"
  Delete "$SMPROGRAMS\LATIF Proposal Studio\Afterlight Interactive Proposal.lnk"
  Delete "$SMPROGRAMS\LATIF Proposal Studio\Afterlight PDF.lnk"
  RMDir "$SMPROGRAMS\LATIF Proposal Studio"
  Delete "$INSTDIR\Studio.html"
  Delete "$INSTDIR\Afterlight.lmf.html"
  Delete "$INSTDIR\Afterlight-Proposal.pdf"
  Delete "$INSTDIR\THIRD-PARTY-NOTICES.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
SectionEnd
