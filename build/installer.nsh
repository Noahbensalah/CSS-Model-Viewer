; Retire l'association .mdl si elle désigne encore ce logiciel.
!macro customUnInstall
  ReadRegStr $0 HKCU "Software\Classes\.mdl" ""
  ${If} $0 == "CSSModelViewer.mdl"
    DeleteRegValue HKCU "Software\Classes\.mdl" ""
  ${EndIf}
  DeleteRegValue HKCU "Software\Classes\.mdl" "CSSModelViewer.mdl_backup"
  DeleteRegKey /ifempty HKCU "Software\Classes\.mdl"
!macroend
