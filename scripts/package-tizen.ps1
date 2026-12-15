param(
    [Parameter(Mandatory = $true)]
    [string]$ProfileName
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$BuildRoot = Join-Path $ProjectRoot ".tizen-build"
$BuildResult = Join-Path $BuildRoot ".buildResult"
$ReleaseDir = Join-Path $ProjectRoot "release"

function Find-TizenCli {
    $fromPath = Get-Command "tizen.bat" -ErrorAction SilentlyContinue
    if ($fromPath) { return $fromPath.Source }

    $candidates = @()
    if ($env:TIZEN_STUDIO) {
        $candidates += Join-Path $env:TIZEN_STUDIO "tools\ide\bin\tizen.bat"
    }
    $candidates += "C:\tizen-studio\tools\ide\bin\tizen.bat"

    foreach ($candidate in $candidates) {
        if (Test-Path $candidate) { return $candidate }
    }
    throw "Could not find tizen.bat. Set TIZEN_STUDIO or add tizen.bat to PATH."
}

$TizenCli = Find-TizenCli

$IconBase64 = Get-Content (Join-Path $ProjectRoot "icon.png.base64") -Raw
$IconBytes = [Convert]::FromBase64String($IconBase64.Trim())
[System.IO.File]::WriteAllBytes((Join-Path $ProjectRoot "icon.png"), $IconBytes)

# Build from a clean staging folder so repository scripts and documentation
# are not copied into the TV application package.
if (Test-Path $BuildRoot) {
    Remove-Item -Path $BuildRoot -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $BuildRoot | Out-Null
Copy-Item -Path (Join-Path $ProjectRoot "config.xml") -Destination $BuildRoot
Copy-Item -Path (Join-Path $ProjectRoot "icon.png") -Destination $BuildRoot
Copy-Item -Path (Join-Path $ProjectRoot "app") -Destination $BuildRoot -Recurse
Copy-Item -Path (Join-Path $ProjectRoot "data") -Destination $BuildRoot -Recurse

Write-Host "Building Samsung Tizen Web App..."
& $TizenCli build-web -- $BuildRoot
if ($LASTEXITCODE -ne 0) {
    throw "tizen build-web failed with exit code $LASTEXITCODE."
}

if (-not (Test-Path $BuildResult)) {
    throw "Tizen build did not create $BuildResult."
}

Write-Host "Signing WGT with certificate profile '$ProfileName'..."
& $TizenCli package -t wgt -s $ProfileName -- $BuildResult
if ($LASTEXITCODE -ne 0) {
    throw "tizen package failed with exit code $LASTEXITCODE."
}

$Candidates = @()
$Candidates += Get-ChildItem -Path $BuildRoot -Filter "*.wgt" -File -Recurse -ErrorAction SilentlyContinue
$Candidates += Get-ChildItem -Path $ProjectRoot -Filter "*.wgt" -File -ErrorAction SilentlyContinue
$Wgt = $Candidates | Sort-Object LastWriteTime -Descending | Select-Object -First 1

if (-not $Wgt) {
    throw "Tizen CLI completed but no WGT was found."
}

New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
$Destination = Join-Path $ReleaseDir "TV-Guide-Tizen.wgt"
Copy-Item -Path $Wgt.FullName -Destination $Destination -Force

Write-Host ""
Write-Host "Signed WGT created:"
Write-Host $Destination
