param(
    [string]$OutputPath
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$BuildRoot = Join-Path $ProjectRoot ".tizen-build"
$ReleaseDir = Join-Path $ProjectRoot "release"

if (-not $OutputPath) {
    $OutputPath = Join-Path $ReleaseDir "TV-Guide-Tizen.wgt"
}

$IconBase64Path = Join-Path $ProjectRoot "icon.png.base64"
$IconPath = Join-Path $ProjectRoot "icon.png"
if (-not (Test-Path $IconBase64Path)) {
    throw "Missing icon.png.base64."
}

$IconBase64 = Get-Content $IconBase64Path -Raw
$IconBytes = [Convert]::FromBase64String($IconBase64.Trim())
[System.IO.File]::WriteAllBytes($IconPath, $IconBytes)

if (Test-Path $BuildRoot) {
    Remove-Item -Path $BuildRoot -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $BuildRoot | Out-Null
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $OutputPath) | Out-Null

Copy-Item -Path (Join-Path $ProjectRoot "config.xml") -Destination $BuildRoot
Copy-Item -Path $IconPath -Destination $BuildRoot
Copy-Item -Path (Join-Path $ProjectRoot "app") -Destination $BuildRoot -Recurse
Copy-Item -Path (Join-Path $ProjectRoot "data") -Destination $BuildRoot -Recurse

# A Tizen WGT is a ZIP archive. Keep config.xml and runtime folders at the ZIP root.
if (Test-Path $OutputPath) {
    Remove-Item -Path $OutputPath -Force
}
$TemporaryZip = [System.IO.Path]::ChangeExtension($OutputPath, ".zip")
if (Test-Path $TemporaryZip) {
    Remove-Item -Path $TemporaryZip -Force
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
    $BuildRoot,
    $TemporaryZip,
    [System.IO.Compression.CompressionLevel]::Optimal,
    $false
)
Move-Item -Path $TemporaryZip -Destination $OutputPath -Force

Write-Host ""
Write-Host "WGT created (without a locally supplied certificate):"
Write-Host $OutputPath
Write-Host "Package root contains config.xml, icon.png, app/, and data/."
Write-Host "Install it through TizenBrew Installer Desktop on the Developer Mode TV."
