@echo off
chcp 65001 >nul
where node >nul 2>nul || (echo Najpierw zainstaluj Node.js: https://nodejs.org & pause & exit /b 1)
node "%~dp0instaluj.mjs" %*
pause
