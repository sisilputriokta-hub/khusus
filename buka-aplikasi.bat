@echo off
title META ADS MONITOR PRO - Aplikasi Desktop
cd /d "%~dp0"
set "NODE_ENV=development"

echo ==================================================
echo   META ADS MONITOR PRO - BOAI DESKTOP APP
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
    echo [1/4] Menginstal dependensi utama...
    call npm install --legacy-peer-deps
    if errorlevel 1 (
        echo [ERROR] Gagal npm install.
        pause
        exit /b 1
    )
)

if not exist "node_modules\electron" (
    echo [2/4] Mengunduh runtime aplikasi desktop Electron...
    call npm install --no-save electron --legacy-peer-deps
    if errorlevel 1 (
        echo [ERROR] Gagal menginstal Electron.
        pause
        exit /b 1
    )
)

set "NEED_BUILD=0"
if not exist "server.js" set "NEED_BUILD=1"
if not exist "dist\index.html" set "NEED_BUILD=1"

if "%NEED_BUILD%"=="1" (
    echo [3/4] Membangun aplikasi produksi...
    call npm run build
    if errorlevel 1 (
        echo [ERROR] Build gagal.
        pause
        exit /b 1
    )
)

if not exist "server.js" (
    echo [ERROR] File server.js tidak ditemukan setelah build.
    pause
    exit /b 1
)

set "ICON_PATH=%~dp0public\favicon.ico"
powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $s1 = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop')+'\META ADS MONITOR PRO.lnk'); $s1.TargetPath='%~dp0buka-aplikasi.bat'; $s1.WorkingDirectory='%~dp0'; $s1.WindowStyle=7; $s1.IconLocation='%ICON_PATH%,0'; $s1.Description='META ADS MONITOR PRO - BOAI Enterprise Desktop App'; $s1.Save(); $s2 = $ws.CreateShortcut([Environment]::GetFolderPath('Programs')+'\META ADS MONITOR PRO.lnk'); $s2.TargetPath='%~dp0buka-aplikasi.bat'; $s2.WorkingDirectory='%~dp0'; $s2.WindowStyle=7; $s2.IconLocation='%ICON_PATH%,0'; $s2.Description='META ADS MONITOR PRO - BOAI Enterprise Desktop App'; $s2.Save()" >nul 2>nul

start "" cmd /c "npx electron electron/main.cjs"
exit /b 0
