param([switch]$Verify, [switch]$Stage)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot)
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$scratch = Join-Path $root 'work\mini'
New-Item -ItemType Directory -Force -Path $scratch | Out-Null
$mapping = Join-Path $root 'moteur\machine.json'
if (!(Test-Path -LiteralPath $mapping)) { throw 'Associe le PC dans VirtualPC avant de compiler Mini.' }
$computer = Get-Content -LiteralPath $mapping -Raw -Encoding UTF8 | ConvertFrom-Json
$uuid = [Guid]::ParseExact([string]$computer.uuid, 'D')
if ($uuid -eq [Guid]::Empty) { throw 'UUID du PC invalide.' }
$localSource = Join-Path $scratch 'LocalPC.g.cs'
Set-Content -LiteralPath $localSource -Value ('internal static partial class LocalPC { const string Id = "' + $uuid.ToString('D') + '"; }') -Encoding ASCII
$source = Join-Path $PSScriptRoot 'Mini.cs'
$compile = @('/nologo','/codepage:65001','/platform:x64','/optimize+','/r:System.Xaml.dll','/r:System.Web.Extensions.dll',
    "/r:$framework\WPF\PresentationCore.dll","/r:$framework\WPF\PresentationFramework.dll","/r:$framework\WPF\WindowsBase.dll",
    "/resource:$PSScriptRoot\Mini.xaml,Mini.xaml","/resource:$root\illustrations\alpine.png,alpine.png")
$compiler = Join-Path $framework 'csc.exe'
if ($Verify) {
    & $compiler @compile '/target:exe' '/main:Verify' "/out:$scratch\Verify.exe" $source $localSource "$PSScriptRoot\LocalPC.cs" "$PSScriptRoot\Verify.cs"
    if ($LASTEXITCODE -ne 0) { throw 'Erreur de compilation des tests.' }
    & "$scratch\Verify.exe" $root
    if ($LASTEXITCODE -ne 0) { throw 'Erreur de vérification.' }
}
$target = if ($Stage) { Join-Path $scratch 'stage' } else { $root }
New-Item -ItemType Directory -Force -Path $target | Out-Null
& $compiler @compile '/target:winexe' '/main:Mini' "/out:$target\VirtualPC Mini.exe" $source $localSource "$PSScriptRoot\LocalPC.cs"
if ($LASTEXITCODE -ne 0) { throw 'Erreur de compilation de VirtualPC Mini.' }
