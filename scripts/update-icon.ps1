$iconPath = "d:\Fahmikun\static\favicon.ico"
$scriptRoot = "d:\Fahmikun"

$wsh = New-Object -ComObject WScript.Shell

# Update Fahmikun Hidden.lnk
$lnkHidden = Join-Path $scriptRoot "Fahmikun Hidden.lnk"
$lnk = $wsh.CreateShortcut($lnkHidden)
$lnk.TargetPath       = "wscript.exe"
$lnk.Arguments        = "`"$scriptRoot\launch-hidden.vbs`""
$lnk.IconLocation     = "$iconPath,0"
$lnk.WorkingDirectory = $scriptRoot
$lnk.Description      = "Fahmikun"
$lnk.Save()
Write-Host "Updated: Fahmikun Hidden.lnk" -ForegroundColor Green

# Update Fahmikun.lnk
$lnkNormal = Join-Path $scriptRoot "Fahmikun.lnk"
$lnk2 = $wsh.CreateShortcut($lnkNormal)
$lnk2.TargetPath       = "wscript.exe"
$lnk2.Arguments        = "`"$scriptRoot\launch-hidden.vbs`""
$lnk2.IconLocation     = "$iconPath,0"
$lnk2.WorkingDirectory = $scriptRoot
$lnk2.Description      = "Fahmikun"
$lnk2.Save()
Write-Host "Updated: Fahmikun.lnk" -ForegroundColor Green

Write-Host "Selesai! Kedua shortcut sudah menggunakan icon Fahmikun." -ForegroundColor Cyan
