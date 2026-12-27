; Retire l'association .mdl si elle désigne encore ce logiciel.
!ifndef MDL_PROGID
  !define MDL_PROGID "CSSModelViewer.mdl"
!endif
!macro customUnInstall
  ReadRegStr $0 HKCU "Software\Classes\.mdl" ""
  ${If} $0 == "${MDL_PROGID}"
    DeleteRegValue HKCU "Software\Classes\.mdl" ""
  ${EndIf}
  DeleteRegValue HKCU "Software\Classes\.mdl" "${MDL_PROGID}_backup"
  DeleteRegKey /ifempty HKCU "Software\Classes\.mdl"
!macroend
