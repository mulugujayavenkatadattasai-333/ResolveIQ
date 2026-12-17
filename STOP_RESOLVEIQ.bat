@echo off
setlocal
cd /d "%~dp0"
title ResolveIQ - Stop Services

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js not found.
    pause
    exit /b 1
)

node "%~dp0scripts\stop.mjs"
pause
exit /b 0

