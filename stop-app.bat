@echo off
title Fahmikun Desktop Stopper
echo Stopping Fahmikun Desktop...
powershell -Command "$conn = Get-NetTCPConnection -LocalPort 7000 -ErrorAction SilentlyContinue; if ($conn) { foreach ($c in $conn) { Stop-Process -Id $c.OwningProcess -Force } echo Fahmikun has been stopped successfully. } else { echo Fahmikun is not running on port 7000. }"
timeout /t 3
