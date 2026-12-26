# VirtualBox 7.0, API COM. Aucun appel aux interfaces de saisie de Windows.
[CmdletBinding()]
param(
    [guid] $VmId,
    [ValidateRange(0, 65535)] [int] $X,
    [ValidateRange(0, 65535)] [int] $Y,
    [switch] $Verifier
)

function Assert-VirtualPcSelection {
    param([guid] $Id)
    $choice = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'machine.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($choice.uuid -ne $Id.ToString() -or $choice.console -isnot [bool] -or !$choice.console) {
        throw 'target'
    }
    $restriction = Join-Path $PSScriptRoot 'protection.json'
    if (Test-Path -LiteralPath $restriction) {
        $rule = Get-Content -LiteralPath $restriction -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($rule.uuid -ne $Id.ToString()) { throw 'target' }
    }
}

function Invoke-VirtualPcClick {
    param($Machine, $Session, [guid] $Id, [int] $Column, [int] $Row, [switch] $ReadOnly)
    # Valeurs de VirtualBox.xidl : Running = 6, LockType.Shared = 1,
    # SessionType.Shared = 3, GuestMonitorStatus.Enabled = 1.
    if ([guid]$Machine.Id -ne $Id -or $Machine.Name.Trim() -eq 'windows') { throw 'target' }
    if ($Machine.State -ne 6) { throw 'state' }
    $Machine.LockMachine($Session, 1)
    try {
        if ($Session.Type -ne 3 -or $Session.Machine.State -ne 6) { throw 'state' }
        if ([guid]$Session.Machine.Id -ne $Id -or $Session.Machine.Name.Trim() -eq 'windows') { throw 'target' }
        if ($Session.Machine.GraphicsAdapter.MonitorCount -ne 1) { throw 'display' }
        $pointer = $Session.Console.Mouse
        if (!$pointer.AbsoluteSupported) { throw 'position' }
        [uint32]$width = 0
        [uint32]$height = 0
        [uint32]$bits = 0
        [int32]$originX = 0
        [int32]$originY = 0
        [int32]$status = 0
        $Session.Console.Display.GetScreenResolution(0, [ref]$width, [ref]$height, [ref]$bits,
            [ref]$originX, [ref]$originY, [ref]$status)
        if ($status -ne 1 -or $originX -ne 0 -or $originY -ne 0) { throw 'display' }
        if ($Column -lt 0 -or $Row -lt 0 -or $Column -ge $width -or $Row -ge $height) { throw 'bounds' }
        if (!$ReadOnly) {
            Assert-VirtualPcSelection $Id
            # Les captures partent de (0,0), IMouse de (1,1).
            try {
                $pointer.PutMouseEventAbsolute(($Column + 1), ($Row + 1), 0, 0, 1)
            } finally {
                $pointer.PutMouseEventAbsolute(($Column + 1), ($Row + 1), 0, 0, 0)
            }
        }
        return @{ clic = !$ReadOnly; x = $Column; y = $Row; largeur = $width; hauteur = $height }
    } finally {
        $Session.UnlockMachine()
    }
}

# Les tests chargent les fonctions seules pour simuler les objets COM.
if ($MyInvocation.InvocationName -eq '.') { return }
$ErrorActionPreference = 'Stop'
try {
    if (!$PSBoundParameters.ContainsKey('X') -or !$PSBoundParameters.ContainsKey('Y') -or !$VmId) { throw 'bounds' }
    Assert-VirtualPcSelection $VmId
    $virtualBox = New-Object -ComObject VirtualBox.VirtualBox
    $connection = New-Object -ComObject VirtualBox.Session
    $instance = $virtualBox.FindMachine($VmId.ToString())
    $result = Invoke-VirtualPcClick $instance $connection $VmId $X $Y -ReadOnly:$Verifier
    $result | ConvertTo-Json -Compress
} catch {
    $code = $_.Exception.Message
    if ($code -notin @('state', 'target', 'position', 'display', 'bounds')) { $code = 'com' }
    @{ error = $code } | ConvertTo-Json -Compress
}
