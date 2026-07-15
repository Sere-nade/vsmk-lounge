@echo off
cd /d "%~dp0"
echo Starting VSMK Stats Bot...
echo Leave this window open while the bot is running.
echo Press Ctrl+C to stop it.
echo.
npm run start
echo.
echo Bot stopped.
pause
