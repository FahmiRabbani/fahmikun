#Requires -Version 5.1
<#
  Fahmikun - native Windows Desktop App Launcher (no Docker).
  
  Starts the local FastAPI server in the background and opens the UI
  in Microsoft Edge or Google Chrome "App Mode" (a clean, chromeless window).
  When you close the app window, the server automatically shuts down.

  Usage:
    Double-click launch-app.bat, or run:
    powershell -ExecutionPolicy Bypass -File .\launch-windows-app.ps1
#>
param(
    [int]$Port = 7000,
    [string]$BindHost = "127.0.0.1"
)

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

function Write-Step($msg) { Write-Host ""; Write-Host ("==> " + $msg) -ForegroundColor Cyan }
function Fail($msg) {
    Write-Host ""
    Write-Host ("ERROR: " + $msg) -ForegroundColor Red
    Write-Host ""
    Read-Host "Press Enter to exit"
    exit 1
}

# 1. Locate a Python interpreter (3.11+ required)
Write-Step "Checking for Python"
function Get-PythonVersionText($launcher, $launcherArgs) {
    try {
        return (& $launcher @launcherArgs -c "import sys; print('.'.join(map(str, sys.version_info[:3])))" 2>$null).Trim()
    } catch {
        return $null
    }
}

$pyExe = $null
$pyArgs = @()
$pyVersion = $null

$pyLauncher = Get-Command py -ErrorAction SilentlyContinue
if ($pyLauncher) {
    foreach ($v in @("-3.13", "-3.12", "-3.11")) {
        $ver = Get-PythonVersionText $pyLauncher.Source @($v)
        if ($ver) {
            $pyExe = $pyLauncher.Source
            $pyArgs = @($v)
            $pyVersion = $ver
            break
        }
    }
}

if (-not $pyExe) {
    $pythonCmd = Get-Command python -ErrorAction SilentlyContinue
    if ($pythonCmd) {
        $ver = Get-PythonVersionText $pythonCmd.Source @()
        if ($ver) {
            $versionParts = $ver.Split('.')
            $major = [int]$versionParts[0]
            $minor = [int]$versionParts[1]
            if ($major -gt 3 -or ($major -eq 3 -and $minor -ge 11)) {
                $pyExe = $pythonCmd.Source
                $pyVersion = $ver
            }
        }
    }
}

if (-not $pyExe) {
    Fail "Couldn't find Python 3.11+ for Windows setup. Install Python 3.11+ (or open the Python launcher with 'py -3.11') from https://www.python.org/downloads/, then re-run this script."
}
$pythonLabel = ("Using Python {0}: {1} {2}" -f $pyVersion, $pyExe, ($pyArgs -join ' ')).TrimEnd()
Write-Host $pythonLabel

# 2. Create the virtualenv if missing
$venvPy = Join-Path $PSScriptRoot "venv\Scripts\python.exe"
if (-not (Test-Path $venvPy)) {
    Write-Step "Creating virtual environment (venv)"
    & $pyExe @pyArgs -m venv venv
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $venvPy)) { Fail "Failed to create the virtual environment." }
} else {
    Write-Host "venv already exists - skipping creation."
}

# 3. Install / update dependencies
Write-Step "Installing/verifying dependencies"
& $venvPy -m pip install --upgrade pip --quiet
& $venvPy -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { Fail "Dependency install failed. Scroll up for the pip error." }

# 4. First-time setup (creates data dirs, DB, .env, admin user)
Write-Step "Running first-time setup"
& $venvPy setup.py
if ($LASTEXITCODE -ne 0) { Fail "setup.py failed." }

# 5. Start the server in the background
Write-Step "Starting backend server in background"
$url = "http://${BindHost}:$Port"
$serverProcess = Start-Process -FilePath $venvPy -ArgumentList "-m uvicorn app:app --host $BindHost --port $Port" -NoNewWindow -PassThru
Write-Host "Server started with PID: $($serverProcess.Id)"

# 6. Wait for the server to become responsive
Write-Step "Waiting for server to become responsive at $url..."
$ready = $false
for ($i = 1; $i -le 30; $i++) {
    if ($serverProcess.HasExited) {
        Fail "Server process exited unexpectedly. Check your settings or logs."
    }
    try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 1 -ErrorAction SilentlyContinue
        if ($response.StatusCode -eq 200) {
            $ready = $true
            break
        }
    } catch {
        # Ignore connection errors while waiting
    }
    Start-Sleep -Seconds 1
}

if (-not $ready) {
    Stop-Process -Id $serverProcess.Id -Force
    Fail "Server failed to respond within 30 seconds."
}

# 7. Locate a browser supporting App Mode (Edge or Chrome)
Write-Step "Launching desktop app window"
$browserPath = $null
$browserArgs = @()

# Path untuk user-data-dir khusus Fahmikun (agar icon & identitas unik)
$fahmikun_profile = Join-Path $PSScriptRoot "data\browser-profile"
$fahmikun_icon    = Join-Path $PSScriptRoot "static\favicon.ico"

# Common paths for Edge and Chrome
$browserPaths = @(
    "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    "C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    "C:\Program Files\Google\Chrome\Application\chrome.exe",
    "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
)

foreach ($path in $browserPaths) {
    if (Test-Path $path) {
        $browserPath = $path
        break
    }
}

if (-not $browserPath) {
    # Fallback: try using registry App Paths or system defaults
    $edgeCmd = Get-Command msedge -ErrorAction SilentlyContinue
    $chromeCmd = Get-Command chrome -ErrorAction SilentlyContinue
    if ($edgeCmd) { $browserPath = $edgeCmd.Source }
    elseif ($chromeCmd) { $browserPath = $chromeCmd.Source }
}

if (-not $browserPath) {
    Write-Host "Could not find Microsoft Edge or Google Chrome. Falling back to default system browser (non-app mode)." -ForegroundColor Yellow
    Start-Process $url
    # Just wait for the server process until the user closes it manually in the console
    Write-Host "Fahmikun is running. Close this window to stop the server." -ForegroundColor Cyan
    $serverProcess.WaitForExit()
} else {
    Write-Host "Found browser: $browserPath"
    Write-Host "Opening Fahmikun in App Mode..."

    # Gunakan user-data-dir khusus Fahmikun agar icon taskbar unik (bukan icon Edge/Chrome)
    if (-not (Test-Path $fahmikun_profile)) {
        New-Item -ItemType Directory -Path $fahmikun_profile -Force | Out-Null
    }
    $browserArgs = @(
        "--app=$url",
        "--new-window",
        "--user-data-dir=$fahmikun_profile"
    )

    # Launch browser
    $appProcess = Start-Process -FilePath $browserPath -ArgumentList $browserArgs -PassThru

    # Update shortcut .lnk dengan icon Fahmikun (jalankan setelah browser muncul)
    if (Test-Path $fahmikun_icon) {
        Start-Sleep -Seconds 2
        try {
            $lnkPath = Join-Path $PSScriptRoot "Fahmikun Hidden.lnk"
            $wsh = New-Object -ComObject WScript.Shell
            $lnk = $wsh.CreateShortcut($lnkPath)
            $lnk.TargetPath      = $browserPath
            $lnk.Arguments       = "--app=$url --new-window --user-data-dir=`"$fahmikun_profile`""
            $lnk.IconLocation    = "$fahmikun_icon,0"
            $lnk.WorkingDirectory = $PSScriptRoot
            $lnk.Description     = "Fahmikun"
            $lnk.Save()
            Write-Host "Shortcut 'Fahmikun Hidden.lnk' diperbarui dengan icon Fahmikun." -ForegroundColor Green
        } catch {
            Write-Host "Info: Tidak bisa update shortcut otomatis: $_" -ForegroundColor Yellow
        }
    }

    Write-Host "Fahmikun is running. To stop the server, close this console window or press Ctrl+C." -ForegroundColor Cyan
    $serverProcess.WaitForExit()
}
