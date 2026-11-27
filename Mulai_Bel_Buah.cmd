@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
    echo Node.js belum terpasang. Pasang Node.js 22 atau lebih baru terlebih dahulu.
    pause
    exit /b 1
)
echo Buka http://localhost:3000 di browser. Tekan Ctrl+C untuk menutup server.
node server.mjs
if errorlevel 1 pause
