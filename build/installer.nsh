; ============================================================================
; MD Editor — custom NSIS uninstall hook
; ============================================================================
; electron-builder loads this automatically from build/installer.nsh.
; We only implement customUnInstall — the standard installer behavior stays.
;
; What this cleans up:
;   The app's "Explorer -> New -> Markdown" toggle (v1.4.x) writes
;   ShellNew subkeys into HKCU\Software\Classes at runtime. Those keys
;   were never touched by the installer, so electron-builder's default
;   uninstaller would leave them behind. We delete them here so an
;   uninstall really means "everything reset".
;
; What we do NOT touch:
;   - User's .md/.txt files anywhere on disk (never touched, ever)
;   - Other apps' file associations (VSCode.md, Antigravity.md, etc.
;     seen in the same OpenWithProgids list belong to other tools)
;   - Global .md class (deleted by electron-builder's standard uninstall
;     since we registered it via fileAssociations)
;
; DeleteRegKey with no /ifempty flag removes even a non-empty subtree.
; The keys may not exist (user never enabled the toggle) — that's fine,
; DeleteRegKey silently does nothing when the key is absent.
; ============================================================================

!macro customUnInstall
  DetailPrint "Cleaning up MD Editor ShellNew registry entries..."
  DeleteRegKey HKCU "Software\Classes\.md\ShellNew"
  DeleteRegKey HKCU "Software\Classes\Markdown File\ShellNew"
!macroend
