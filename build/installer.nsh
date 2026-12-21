; Extra install steps for HEIC Viewer, picked up automatically by electron-builder.
;
; Registers the thumbnail extension (resources\HeicThumbnail.dll) so Explorer shows
; the photo itself for .heic files instead of an icon. Everything is written to the
; same place as the rest of the install (the current user, unless installed for
; all users) and removed again on uninstall.

!define HEIC_THUMB_CLSID "{8A8E82B6-E246-4055-BA24-695ECF408FF3}"
; The shell's fixed ID for "thumbnail provider".
!define HEIC_THUMB_SLOT "ShellEx\{e357fccd-a995-4576-b01f-234630154e96}"

!macro heicThumbRegister KEY
  WriteRegStr SHELL_CONTEXT "Software\Classes\${KEY}\${HEIC_THUMB_SLOT}" "" "${HEIC_THUMB_CLSID}"
  ; No app icon stamped on the corner of each thumbnail.
  WriteRegStr SHELL_CONTEXT "Software\Classes\${KEY}" "TypeOverlay" ""
!macroend

!macro heicThumbUnregister KEY
  ReadRegStr $R0 SHELL_CONTEXT "Software\Classes\${KEY}\${HEIC_THUMB_SLOT}" ""
  ${If} $R0 == "${HEIC_THUMB_CLSID}"
    DeleteRegKey SHELL_CONTEXT "Software\Classes\${KEY}\${HEIC_THUMB_SLOT}"
    DeleteRegKey /ifempty SHELL_CONTEXT "Software\Classes\${KEY}\ShellEx"
    DeleteRegValue SHELL_CONTEXT "Software\Classes\${KEY}" "TypeOverlay"
    DeleteRegKey /ifempty SHELL_CONTEXT "Software\Classes\${KEY}"
  ${EndIf}
!macroend

!macro customInstall
  ${If} ${FileExists} "$INSTDIR\resources\HeicThumbnail.dll"
    WriteRegStr SHELL_CONTEXT "Software\Classes\CLSID\${HEIC_THUMB_CLSID}" "" "HEIC Viewer thumbnails"
    WriteRegStr SHELL_CONTEXT "Software\Classes\CLSID\${HEIC_THUMB_CLSID}\InprocServer32" "" "$INSTDIR\resources\HeicThumbnail.dll"
    WriteRegStr SHELL_CONTEXT "Software\Classes\CLSID\${HEIC_THUMB_CLSID}\InprocServer32" "ThreadingModel" "Apartment"
    ; Explorer looks in several places depending on which app is the default for
    ; the file type, so the extension is listed in each of them.
    !insertmacro heicThumbRegister ".heic"
    !insertmacro heicThumbRegister ".heif"
    !insertmacro heicThumbRegister "SystemFileAssociations\.heic"
    !insertmacro heicThumbRegister "SystemFileAssociations\.heif"
    !insertmacro heicThumbRegister "HEIC Photo"
    ; Tells Explorer file types changed, so it redraws without a sign-out.
    System::Call "shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)"
  ${EndIf}
!macroend

!macro customUnInstall
  !insertmacro heicThumbUnregister ".heic"
  !insertmacro heicThumbUnregister ".heif"
  !insertmacro heicThumbUnregister "SystemFileAssociations\.heic"
  !insertmacro heicThumbUnregister "SystemFileAssociations\.heif"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\CLSID\${HEIC_THUMB_CLSID}"
  System::Call "shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)"
!macroend
