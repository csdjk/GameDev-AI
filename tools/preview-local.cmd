@echo off
setlocal
cd /d "%~dp0.."
title GameDev-AI Local Preview
set "UNITY_ASSET_PROFILE=public"
rem Local editing requires the development server and its loopback-only API.
call npm run dev -- --host 127.0.0.1 --port 4900 --strictPort
if errorlevel 1 pause
