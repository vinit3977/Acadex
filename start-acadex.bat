@echo off
title Acadex / EduCore Server
cd /d "%~dp0"
start "" /b cmd /c "timeout /t 1 /nobreak >nul & start http://localhost:3000"
node server.js
pause
