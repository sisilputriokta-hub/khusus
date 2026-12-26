@echo off
title META ADS MONITOR PRO - 1-Klik Shortcut & Jalankan Langsung
cd /d "%~dp0"
set "NODE_ENV=development"

echo ==================================================
echo   META ADS MONITOR PRO - JALAN PINTAS 1-KLIK
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js belum terinstal. Unduh di https://nodejs.org
    pause
    exit /b 1
)

echo [1/5] Membersihkan proses lama di port 3000 agar tidak bentrok...
where pm2 >nul 2>nul
if not errorlevel 1 (
    call pm2 stop all >nul 2>nul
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
    echo [2/5] Menginstal/melengkapi dependensi proyek...
    call npm install --legacy-peer-deps
    if errorlevel 1 (
        echo [ERROR] Gagal npm install.
        pause
        exit /b 1
    )
) else (
    echo [2/5] Dependensi utama lengkap.
)

if not exist "node_modules\electron" (
    echo [2b/5] Menyiapkan runtime desktop Electron...
    call npm install --no-save electron --legacy-peer-deps
    if errorlevel 1 (
        echo [ERROR] Gagal menginstal Electron.
        pause
        exit /b 1
    )
)

echo [3/5] Membangun ulang aplikasi versi terbaru...
call npm run clean
call npm run build
if errorlevel 1 (
    echo [ERROR] Build gagal. Periksa log di atas.
    pause
    exit /b 1
)

if not exist "server.js" (
    echo [ERROR] File server.js gagal dibuat oleh proses build.
    pause
    exit /b 1
)

echo [4/5] Memperbarui Jalan Pintas (Shortcut) di Desktop ^& Start Menu...
set "ICON_PATH=%~dp0public\favicon.ico"
powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $d = [Environment]::GetFolderPath('Desktop') + '\META ADS MONITOR PRO.lnk'; $s1 = $ws.CreateShortcut($d); $s1.TargetPath = '%~dp0buka-aplikasi.bat'; $s1.WorkingDirectory = '%~dp0'; $s1.WindowStyle = 7; $s1.IconLocation = '%ICON_PATH%,0'; $s1.Description = 'META ADS MONITOR PRO - BOAI Enterprise'; $s1.Save(); $sm = [Environment]::GetFolderPath('Programs') + '\META ADS MONITOR PRO.lnk'; $s2 = $ws.CreateShortcut($sm); $s2.TargetPath = '%~dp0buka-aplikasi.bat'; $s2.WorkingDirectory = '%~dp0'; $s2.WindowStyle = 7; $s2.IconLocation = '%ICON_PATH%,0'; $s2.Description = 'META ADS MONITOR PRO - BOAI Enterprise'; $s2.Save()" >nul 2>nul

echo [5/5] Menjalankan META ADS MONITOR PRO sekarang...
start "" cmd /c "npx electron electron/main.cjs"
exit /b 0
