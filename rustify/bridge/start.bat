@echo off
setlocal
cd /d "%~dp0"
where dotnet >nul 2>nul
if errorlevel 1 (
  echo .NET 10 SDK is required.
  echo Install it from https://dotnet.microsoft.com/download/dotnet/10.0
  pause
  exit /b 1
)
echo Starting RUSTIFY Bridge on http://127.0.0.1:8765
dotnet run --project RustifyBridge.csproj
pause
