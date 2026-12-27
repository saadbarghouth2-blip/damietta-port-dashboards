@echo off
cd /d %~dp0
echo Installing packages if needed...
call npm install
if errorlevel 1 pause
cls
echo Starting Damietta Port 3D Dashboard...
call npm run dev
pause
