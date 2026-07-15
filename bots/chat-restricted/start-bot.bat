@echo off
cd /d "%~dp0"

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo I created a .env file for you.
  echo Open .env in Notepad, fill in DISCORD_BOT_TOKEN and your whitelist, then run this again.
  pause
  exit /b 1
)

npm start
pause
