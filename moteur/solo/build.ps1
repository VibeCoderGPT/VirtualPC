param([switch]$Verify, [switch]$Stage)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot)
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$scratch = Join-Path $root 'work\solo'
New-Item -ItemType Directory -Force -Path $scratch | Out-Null
$mapping = Join-Path $root 'moteur\machine.json'
if (!(Test-Path -LiteralPath $mapping)) { throw 'Associe le PC dans VirtualPC avant de compiler.' }
$computer = Get-Content -LiteralPath $mapping -Raw -Encoding UTF8 | ConvertFrom-Json
$uuid = [Guid]::ParseExact([string]$computer.uuid, 'D')
if ($uuid -eq [Guid]::Empty) { throw 'UUID du PC invalide.' }
$localSource = Join-Path $scratch 'LocalPC.g.cs'
Set-Content -LiteralPath $localSource -Value ('internal static partial class LocalPC { internal const string Id = "' + $uuid.ToString('D') + '"; }') -Encoding ASCII
$compile = @('/nologo','/codepage:65001','/platform:x64','/optimize+','/r:System.Xaml.dll','/r:System.Web.Extensions.dll',
    "/r:$framework\WPF\PresentationCore.dll","/r:$framework\WPF\PresentationFramework.dll","/r:$framework\WPF\WindowsBase.dll",
    "/resource:$PSScriptRoot\Solo.xaml,Solo.xaml","/resource:$root\illustrations\alpine.png,alpine.png",
    "/resource:$PSScriptRoot\virtualpc.ico,virtualpc.ico",'/r:System.Drawing.dll','/r:Microsoft.CSharp.dll')
$files = @("$PSScriptRoot\Solo.cs","$PSScriptRoot\Extras.cs","$PSScriptRoot\Appearance.cs",
    "$PSScriptRoot\WindowBar.cs","$root\moteur\mini\LocalPC.cs",$localSource)
$compiler = Join-Path $framework 'csc.exe'
$target = if ($Stage) { Join-Path $scratch 'stage' } else { $root }
New-Item -ItemType Directory -Force -Path $target | Out-Null
& $compiler @compile '/target:winexe' '/main:WindowBar' "/win32icon:$PSScriptRoot\virtualpc.ico" "/win32manifest:$PSScriptRoot\app.manifest" "/out:$target\VirtualPC.exe" @files
if ($LASTEXITCODE -ne 0) { throw 'Erreur de compilation de VirtualPC.' }
if ($Verify) {
    & $compiler @compile '/target:exe' '/main:Verify' "/out:$scratch\Verify.exe" @files "$PSScriptRoot\Verify.cs"
    if ($LASTEXITCODE -ne 0) { throw 'Erreur de compilation des tests.' }
    & "$scratch\Verify.exe" $scratch
    if ($LASTEXITCODE -ne 0) { throw 'Erreur de vérification.' }
}
