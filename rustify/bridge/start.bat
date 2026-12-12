@echo off
setlocal
cd /d "%~dp0"

if exist "%~dp0RustifyBridge.exe" (
  echo Starting standalone RUSTIFY Bridge...
  "%~dp0RustifyBridge.exe"
  pause
  exit /b %errorlevel%
)

where dotnet >nul 2>nul
if errorlevel 1 (
  echo .NET 10 SDK is required for source mode.
  echo Download the standalone Windows build from GitHub Actions instead,
  echo or install .NET 10 SDK from https://dotnet.microsoft.com/download/dotnet/10.0
  pause
  exit /b 1
)

echo Starting RUSTIFY Bridge on http://127.0.0.1:8765
dotnet run --project RustifyBridge.csproj
pause
