@echo off
setlocal
cd /d "%~dp0"
title ResolveIQ - First-Time Setup

echo ============================================================================
echo   ResolveIQ - Automated First-Time Setup
echo ============================================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Opening https://nodejs.org/ so you can install Node.js LTS...
    start "" "https://nodejs.org/"
    pause
    exit /b 1
)

node "%~dp0scripts\setup.mjs"
set EXIT_CODE=%errorlevel%

echo.
if %EXIT_CODE% neq 0 (
    echo [ERROR] Setup encountered an issue. Review logs\setup.log for details.
) else (
    echo Setup completed. You can now double-click START_RESOLVEIQ.bat anytime.
)
pause
exit /b %EXIT_CODE%

