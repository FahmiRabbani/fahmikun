#Requires -Version 5.1
<#
  Fahmikun PWA Installer - Instal Fahmikun sebagai PWA (Progressive Web App)
  sehingga muncul di taskbar dengan LOGO FAHMIKUN, bukan logo browser.
#>
param(
    [int]$Port = 7000
)

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

$url = "http://127.0.0.1:${Port}"
$venvPy = Join-Path $PSScriptRoot "venv\Scripts\python.exe"

# 1. Start server di background
Write-Host ">>> Menjalankan server Fahmikun..." -ForegroundColor Cyan
$server = Start-Process -FilePath $venvPy -ArgumentList "-m uvicorn app:app --host 127.0.0.1 --port $Port" -NoNewWindow -PassThru

# 2. Tunggu server siap
Write-Host ">>> Menunggu server siap..." -ForegroundColor Cyan
$ready = $false
for ($i = 1; $i -le 30; $i++) {
    try {
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 1 -ErrorAction SilentlyContinue
        if ($r.StatusCode -eq 200) { $ready = $true; break }
    } catch {}
    Start-Sleep -Seconds 1
}

if (-not $ready) {
    Write-Host "ERROR: Server gagal start." -ForegroundColor Red
    exit 1
}

Write-Host "  OK: Server berjalan di $url" -ForegroundColor Green

# 3. Cari browser (prioritas Edge)
$browsers = @(
    @{ Path = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"; Name = "Edge" },
    @{ Path = "C:\Program Files\Microsoft\Edge\Application\msedge.exe"; Name = "Edge" },
    @{ Path = "C:\Program Files\Google\Chrome\Application\chrome.exe"; Name = "Chrome" },
    @{ Path = "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"; Name = "Chrome" }
)

$browserPath = $null
$browserName = $null
foreach ($b in $browsers) {
    if (Test-Path $b.Path) {
        $browserPath = $b.Path; $browserName = $b.Name; break
    }
}

if (-not $browserPath) {
    $edgeCmd = Get-Command msedge -ErrorAction SilentlyContinue
    $chromeCmd = Get-Command chrome -ErrorAction SilentlyContinue
    if ($edgeCmd) { $browserPath = $edgeCmd.Source; $browserName = "Edge" }
    elseif ($chromeCmd) { $browserPath = $chromeCmd.Source; $browserName = "Chrome" }
}

if (-not $browserPath) {
    Write-Host "Edge/Chrome tidak ditemukan. Buka manual: $url lalu install sebagai PWA." -ForegroundColor Yellow
    Start-Process $url
    $server.WaitForExit()
    exit
}

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  Fahmikun siap di $url" -ForegroundColor Green
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Langkah selanjutnya:" -ForegroundColor White
Write-Host "  1. Browser akan terbuka ke halaman Fahmikun" -ForegroundColor White
Write-Host "  2. Klik icon $(if ($browserName -eq 'Edge') { '⊕' } else { '⋮' }) Install Fahmikun di address bar" -ForegroundColor Yellow
Write-Host "  3. Setelah di-install, Fahmikun akan muncul" -ForegroundColor White
Write-Host "     di taskbar dengan LOGO FAHMIKUN sendiri!    " -ForegroundColor Green
Write-Host ""
Write-Host "  (Tutup jendela PowerShell ini untuk stop server)" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# 4. Buka browser
Start-Process -FilePath $browserPath -ArgumentList $url

$server.WaitForExit()
