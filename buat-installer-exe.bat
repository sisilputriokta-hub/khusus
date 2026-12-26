@echo off
title Build File .EXE - META ADS MONITOR PRO
cd /d "%~dp0"
set "NODE_ENV=development"

echo ==================================================
echo   MEMBUAT FILE APLIKASI WINDOWS (.EXE)
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js belum terinstal. Unduh di https://nodejs.org
    pause
    exit /b 1
)

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3000 " ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>nul
)

set "NEED_INSTALL=0"
if not exist "node_modules\vite-plugin-pwa" set "NEED_INSTALL=1"
if not exist "node_modules\jspdf" set "NEED_INSTALL=1"
if not exist "node_modules\esbuild" set "NEED_INSTALL=1"
if not exist "node_modules\express" set "NEED_INSTALL=1"

if "%NEED_INSTALL%"=="1" (
    echo [1/4] Menginstal/melengkapi dependensi...
    call npm install --legacy-peer-deps
    if errorlevel 1 (
        pause
        exit /b 1
    )
)

echo [2/4] Menyiapkan Electron ^& Builder...
if not exist "node_modules\electron" (
    call npm install --no-save electron electron-builder --legacy-peer-deps
) else if not exist "node_modules\electron-builder" (
    call npm install --no-save electron-builder --legacy-peer-deps
)

echo [3/4] Membersihkan sisa build lama ^& membangun aplikasi baru...
call npm run clean
call npm run build
if errorlevel 1 (
    echo [ERROR] Build aplikasi gagal.
    pause
    exit /b 1
)

echo [4/4] Mengemas menjadi file .EXE di folder release\ ...
call npx electron-builder --config electron-builder.json --win
if errorlevel 1 (
    echo [ERROR] Gagal membuat file .EXE.
    pause
    exit /b 1
)

if exist "%cd%\release\win-unpacked\META ADS MONITOR PRO.exe" (
    powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop')+'\META ADS MONITOR PRO.lnk'); $s.TargetPath='%cd%\release\win-unpacked\META ADS MONITOR PRO.exe'; $s.WorkingDirectory='%cd%\release\win-unpacked'; $s.IconLocation='%~dp0public\favicon.ico,0'; $s.Description='META ADS MONITOR PRO - Desktop App'; $s.Save()" >nul 2>nul
) else if exist "%cd%\release\META-ADS-MONITOR-PRO-Portable.exe" (
    powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop')+'\META ADS MONITOR PRO.lnk'); $s.TargetPath='%cd%\release\META-ADS-MONITOR-PRO-Portable.exe'; $s.WorkingDirectory='%cd%\release'; $s.IconLocation='%~dp0public\favicon.ico,0'; $s.Description='META ADS MONITOR PRO - Portable App'; $s.Save()" >nul 2>nul
)

echo.
echo ==================================================
echo   SELESAI! File aplikasi .EXE ^& Shortcut siap!
echo   - Installer : %cd%\release\META-ADS-MONITOR-PRO-Setup.exe
echo   - Langsung  : %cd%\release\win-unpacked\META ADS MONITOR PRO.exe
echo ==================================================
start "" "%cd%\release"
pause
