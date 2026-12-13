@echo off
setlocal
cd /d "%~dp0"

echo.
echo  RUSTIFY Bridge 0.4.0
echo  -------------------
echo.

where tailscale >nul 2>nul
if errorlevel 1 (
  echo [INFO] Tailscale not found. Local-only mode will be available.
  echo        For secure remote access, install Tailscale on this PC and phone:
  echo        https://tailscale.com/download
) else (
  echo [INFO] Configuring PRIVATE Tailscale Serve on port 8765...
  echo        This uses Serve inside your tailnet, NOT public Funnel.
  tailscale serve --bg 8765
  echo.
  echo [INFO] Tailscale Serve status:
  tailscale serve status
  echo.
)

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
