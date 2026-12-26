@echo off
title META ADS MONITOR PRO - Server Proxy & PM2
cd /d "%~dp0"

echo ==================================================
echo   META ADS MONITOR PRO - LAN SERVER (PM2)
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js belum terinstal. Silakan unduh di https://nodejs.org
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [1/4] Menginstal library Node.js...
    call npm install --legacy-peer-deps
    if errorlevel 1 (
        echo [ERROR] Gagal menjalankan npm install.
        pause
        exit /b 1
    )
) else (
    echo [1/4] Folder node_modules sudah siap.
)

where pm2 >nul 2>nul
if errorlevel 1 (
    echo [2/4] Menginstal PM2 secara global...
    call npm install -g pm2 --legacy-peer-deps
) else (
    echo [2/4] PM2 sudah terinstal.
)

echo [3/4] Membangun aplikasi produksi...
call npm run build
if errorlevel 1 (
    echo [ERROR] Build gagal. Periksa pesan di atas.
    pause
    exit /b 1
)

echo [4/4] Menjalankan META ADS MONITOR PRO di latar belakang via PM2...
call pm2 start ecosystem.config.cjs --env production
call pm2 save

echo.
echo ==================================================
echo   BERHASIL! Server Proxy aktif di port 3000.
echo   Buka di browser: http://127.0.0.1:3000
echo   Atau lewat IP PC Anda: http://IP-PC-ANDA:3000
echo ==================================================
pause
