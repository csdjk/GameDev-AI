@echo off
setlocal
cd /d "%~dp0"
title GameDev-AI - Meadow
set "UNITY_ASSET_PROFILE=public"
set "page=/GameDev-AI/effects/?collection=urp&case=ad1a8d08174bcef4ebabbf60cfe8f8b3&lang=zh"
curl.exe --noproxy "*" -fs --max-time 2 -o NUL "http://127.0.0.1:5189%page%"
if not errorlevel 1 (
  start "" "http://127.0.0.1:5189%page%"
  exit /b
)
node node_modules\vite\bin\vite.js --host 127.0.0.1 --port 5189 --strictPort --open "%page%"
if errorlevel 1 pause
