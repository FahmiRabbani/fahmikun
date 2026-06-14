@echo off
title Fahmikun PWA Launcher
cd /d "%~dp0"

echo Starting Fahmikun server...
start /min "" powershell -ExecutionPolicy Bypass -Command "& { .\venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 7000 }"

echo Waiting for server...
:wait
timeout /t 2 /nobreak >nul
powershell -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:7000' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; exit 1" >nul 2>&1
if errorlevel 1 goto wait

echo.
echo ============================================
echo  Fahmikun sudah siap di http://localhost:7000
echo ============================================
echo.
echo  Buka Edge/Chrome, buka http://localhost:7000
echo  Klik icon "+" di address bar untuk 
echo  "Install Fahmikun as app"
echo.
echo  Setelah di-install, Fahmikun akan muncul
echo  di taskbar dengan LOGO FAHMIKUN sendiri!
echo.
echo  Tutup jendela ini untuk stop server.
echo ============================================
echo.

start http://localhost:7000
pause
taskkill /f /im python.exe >nul 2>&1
