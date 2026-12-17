@echo off
setlocal
cd /d "%~dp0"
title ResolveIQ - One-Click Launcher

echo ============================================================================
echo   ResolveIQ - Starting Services
echo ============================================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is required. Please run SETUP_RESOLVEIQ.bat first.
    pause
    exit /b 1
)

node "%~dp0scripts\start.mjs"
set EXIT_CODE=%errorlevel%

if %EXIT_CODE% neq 0 (
    echo.
    echo [ERROR] ResolveIQ failed to start cleanly. See logs\startup.log for details.
    pause
    exit /b %EXIT_CODE%
)

echo.
echo ResolveIQ is running in the background. Use STOP_RESOLVEIQ.bat to stop it.
timeout /t 4 /nobreak >nul
exit /b 0

