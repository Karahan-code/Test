@echo off
REM One-click: creates the "Test" shortcut on your Desktop
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\create-shortcut.ps1"
pause
