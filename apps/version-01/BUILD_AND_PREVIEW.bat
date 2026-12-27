@echo off
cd /d %~dp0
echo Installing packages if needed...
call npm install
if errorlevel 1 pause
echo Building production version...
call npm run build
if errorlevel 1 pause
echo Previewing production build...
call npm run preview
pause
