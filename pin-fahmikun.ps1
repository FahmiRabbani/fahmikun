#Requires -Version 5.1
<#
  pin-fahmikun.ps1
  Memperbarui shortcut Fahmikun dengan icon dan mem-pin-nya ke taskbar Windows.
  Cukup dijalankan SEKALI. Setelah di-pin, cukup klik icon taskbar untuk launch.
#>
param()

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $PSCommandPath
if (-not $ScriptDir) { $ScriptDir = $PSScriptRoot }

$ShortcutPath = Join-Path $ScriptDir "Fahmikun.lnk"
$TargetPath   = Join-Path $ScriptDir "launch-app.bat"
$IconPath     = Join-Path $ScriptDir "docs\fahmikun.ico"
$Description  = "Fahmikun AI Chat"

# ── 1. Buat / update shortcut ──
Write-Host ">>> Memperbarui shortcut Fahmikun..." -ForegroundColor Cyan

$wsh = New-Object -ComObject WScript.Shell
$lnk = $wsh.CreateShortcut($ShortcutPath)
$lnk.TargetPath      = $TargetPath
$lnk.IconLocation    = "$IconPath,0"
$lnk.WorkingDirectory = $ScriptDir
$lnk.Description     = $Description
$lnk.Save()

if (-not (Test-Path $ShortcutPath)) {
    Write-Host "ERROR: Gagal membuat shortcut." -ForegroundColor Red
    exit 1
}
Write-Host "  OK: Shortcut diperbarui → $ShortcutPath" -ForegroundColor Green

# ── 2. Pin ke taskbar ──
Write-Host ">>> Mem-pin Fahmikun ke taskbar..." -ForegroundColor Cyan

try {
    $shell = New-Object -ComObject Shell.Application
    $folder = $shell.Namespace($ScriptDir)
    $item = $folder.ParseName("Fahmikun.lnk")
    if (-not $item) {
        Write-Host "ERROR: Tidak dapat menemukan Fahmikun.lnk di folder." -ForegroundColor Red
        exit 1
    }
    $item.InvokeVerb("taskbarpin")
    Write-Host "  OK: Fahmikun berhasil di-pin ke taskbar!" -ForegroundColor Green
} catch {
    Write-Host ""
    Write-Host "PERHATIAN: Tidak bisa pin otomatis: $_" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "Cara manual: Klik kanan Fahmikun.lnk → Pin to taskbar" -ForegroundColor Cyan
    exit 0
}

# ── 3. Selesai ──
Write-Host ""
Write-Host "========================" -ForegroundColor Cyan
Write-Host "  Fahmikun siap di taskbar!" -ForegroundColor Green
Write-Host "========================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Cukup klik icon Fahmikun di taskbar untuk menjalankan aplikasi." -ForegroundColor White
