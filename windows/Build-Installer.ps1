param([string]$OutputDirectory = (Join-Path $PSScriptRoot '..\dist'))

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$output = [IO.Path]::GetFullPath($OutputDirectory)
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('BelBuah-build-' + [guid]::NewGuid().ToString('N'))
$payload = Join-Path $scratch 'payload'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) { throw 'Compiler .NET Framework 64-bit tidak ditemukan.' }

function Invoke-Compiler {
    & $compiler '/nologo' @args
    if ($LASTEXITCODE -ne 0) { throw "Compiler berhenti dengan kode $LASTEXITCODE." }
}

try {
    $null = New-Item -ItemType Directory -Path $payload,(Join-Path $payload 'windows'),$output -Force
    foreach ($name in 'server.mjs','package.json','README.md','public') {
        Copy-Item -LiteralPath (Join-Path $project $name) -Destination $payload -Recurse
    }
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'desktop-server.mjs') -Destination (Join-Path $payload 'windows')
    $version = (Get-Content -LiteralPath (Join-Path $project 'package.json') -Raw | ConvertFrom-Json).version
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Versi package.json harus berbentuk X.Y.Z.' }
    $versionFile = Join-Path $scratch 'AssemblyVersion.cs'
    @"
using System.Reflection;
[assembly: AssemblyTitle("Bel Buah")]
[assembly: AssemblyProduct("Bel Buah")]
[assembly: AssemblyVersion("$version.0")]
[assembly: AssemblyFileVersion("$version.0")]
"@ | Set-Content -LiteralPath $versionFile -Encoding UTF8

    $paths = Join-Path $PSScriptRoot 'WindowsPaths.cs'
    $icon = Join-Path $PSScriptRoot 'BelBuah.ico'
    $launcher = Join-Path $payload 'BelBuah.exe'
    Invoke-Compiler '/target:winexe' '/platform:x64' '/optimize+' "/out:$launcher" "/win32icon:$icon" '/reference:System.Windows.Forms.dll' $versionFile $paths (Join-Path $PSScriptRoot 'Launcher.cs')

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = Join-Path $scratch 'payload.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($payload,$zip,[IO.Compression.CompressionLevel]::Optimal,$false)
    $builtSetup = Join-Path $scratch 'Bel_Buah_Setup_x64.exe'
    Invoke-Compiler '/target:winexe' '/platform:x64' '/optimize+' "/out:$builtSetup" "/win32icon:$icon" '/reference:System.Windows.Forms.dll' '/reference:System.Drawing.dll' '/reference:System.IO.Compression.dll' '/reference:System.IO.Compression.FileSystem.dll' '/reference:Microsoft.CSharp.dll' "/resource:$zip,BelBuah.Payload.zip" $versionFile $paths (Join-Path $PSScriptRoot 'Setup.cs')
    Copy-Item -LiteralPath $builtSetup -Destination $output -Force
    Get-Item -LiteralPath (Join-Path $output 'Bel_Buah_Setup_x64.exe')
}
finally {
    $resolved = Resolve-Path -LiteralPath $scratch -ErrorAction SilentlyContinue
    if ($resolved -and $resolved.Path -eq [IO.Path]::GetFullPath($scratch)) {
        Remove-Item -LiteralPath $resolved.Path -Recurse -Force
    }
}
