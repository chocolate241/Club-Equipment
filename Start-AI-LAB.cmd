@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || set "PATH=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin;%PATH%"
node server.js
if errorlevel 1 pause
