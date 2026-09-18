@echo off
chcp 65001 >nul
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\start-final-test.ps1"
if errorlevel 1 (
  echo.
  echo 启动失败，请查看上方错误和 data\runtime\bridge.stderr.log
  pause
  exit /b 1
)
echo.
echo WorkBuddy Bridge 已启动，Web 控制台已打开。
pause
