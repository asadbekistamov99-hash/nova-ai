; Additions to electron-builder's installer.
!define MUI_LANGDLL_ALLLANGUAGES
!define MUI_LANGDLL_WINDOWTITLE "NOVA AI"
!define MUI_LANGDLL_INFO "Tilni tanlang / Выберите язык / Select a language"

; NSIS has Uzbek too, but its translation is full of mistakes; this one is ours.
!macro customHeader
  !insertmacro MUI_LANGUAGEEX "${BUILD_RESOURCES_DIR}/lang" "Uzbek"
  LangString win7Required ${LANG_UZBEK} "Windows 7 yoki yangiroq versiya kerak"
  LangString x64WinRequired ${LANG_UZBEK} "64 bitli Windows kerak"
  LangString appRunning ${LANG_UZBEK} "${PRODUCT_NAME} ishlab turibdi. Uni yopish uchun OK ni bosing."
  LangString appCannotBeClosed ${LANG_UZBEK} "${PRODUCT_NAME} yopilmadi. Uni soat yonidagi belgisidan yoping va qayta urinib ko'ring."
  LangString installing ${LANG_UZBEK} "O'rnatilmoqda, kuting..."
  LangString areYouSureToUninstall ${LANG_UZBEK} "${PRODUCT_NAME} o'chirilsinmi?"
  LangString decompressionFailed ${LANG_UZBEK} "Fayllar ochilmadi. O'rnatuvchini qayta ishga tushiring."
  LangString uninstallFailed ${LANG_UZBEK} "Eski versiya fayllari o'chmadi. O'rnatuvchini qayta ishga tushiring."
  LangString chooseInstallationOptions ${LANG_UZBEK} "O'rnatish turi"
  LangString chooseUninstallationOptions ${LANG_UZBEK} "O'chirish turi"
  LangString whichInstallationShouldBeRemoved ${LANG_UZBEK} "Qaysi biri o'chirilsin?"
  LangString whoShouldThisApplicationBeInstalledFor ${LANG_UZBEK} "Dastur kim uchun o'rnatilsin?"
  LangString selectUserMode ${LANG_UZBEK} "Dastur hamma uchun yoki faqat siz uchun o'rnatilishi mumkin."
  LangString whichInstallationRemove ${LANG_UZBEK} "Dastur hamma uchun ham, siz uchun ham o'rnatilgan. Qaysi biri o'chirilsin?"
  LangString freshInstallForAll ${LANG_UZBEK} "Hamma uchun o'rnatiladi (administrator ruxsati kerak)."
  LangString freshInstallForCurrent ${LANG_UZBEK} "Faqat siz uchun o'rnatiladi."
  LangString onlyForMe ${LANG_UZBEK} "Faqat &men uchun"
  LangString forAll ${LANG_UZBEK} "&Hamma uchun"
  LangString loginWithAdminAccount ${LANG_UZBEK} "Davom etish uchun administrator hisobi kerak."
  LangString perUserInstallExists ${LANG_UZBEK} "Siz uchun allaqachon o'rnatilgan."
  LangString perUserInstall ${LANG_UZBEK} "Siz uchun o'rnatilgan."
  LangString perMachineInstallExists ${LANG_UZBEK} "Hamma uchun allaqachon o'rnatilgan."
  LangString perMachineInstall ${LANG_UZBEK} "Hamma uchun o'rnatilgan."
  LangString reinstallUpgrade ${LANG_UZBEK} "Yangilanadi."
  LangString uninstall ${LANG_UZBEK} "O'chiriladi."
!macroend

; The language chosen last time is offered first.
!macro preInit
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" "Language"
  ${if} $0 != ""
    StrCpy $LANGUAGE $0
  ${endif}
!macroend

; For the current user only: no administrator question.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; Closing the window only hides the app, and a portable copy may be running, so it is stopped here.
!macro customCheckAppRunning
  nsExec::Exec `"$SYSDIR\taskkill.exe" /f /im "${APP_EXECUTABLE_FILENAME}"`
  Pop $R0
  ${if} $R0 == 0
    Sleep 1500
  ${endif}
!macroend

!macro customInstall
  WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" "Language" $LANGUAGE
!macroend

!macro customUnInit
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" "Language"
  ${if} $0 != ""
    StrCpy $LANGUAGE $0
  ${endif}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.nova.ai"
  ${endif}
!macroend
