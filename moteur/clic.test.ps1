$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'clic.ps1')

# Aucune instance COM. La selection et les interactions sont toutes simulees.
function Assert-VirtualPcSelection {
    param([guid] $Id)
    if ($Id -ne $script:fakeId) { throw 'target' }
}

class FakeDisplay {
    [void] GetScreenResolution([int]$monitor, [ref]$width, [ref]$height, [ref]$bits,
            [ref]$originX, [ref]$originY, [ref]$status) {
        if ($monitor -ne 0) { throw 'monitor' }
        $width.Value = [uint32]800
        $height.Value = [uint32]600
        $status.Value = 1
    }
}

$script:fakeId = [guid]::NewGuid()
$machine = [pscustomobject]@{
    Id = $script:fakeId; Name = 'Simulateur'; State = 6
    GraphicsAdapter = @{ MonitorCount = 1 }
}
$mouse = [pscustomobject]@{ AbsoluteSupported = $true; Recorded = @(); Fail = $false }
$mouse | Add-Member ScriptMethod PutMouseEventAbsolute {
    param($xPos, $yPos, $dz, $dw, $button)
    $this.Recorded += "$xPos $yPos $dz $dw $button"
    if ($button -and $this.Fail) { throw 'mouse' }
}
$session = [pscustomobject]@{
    Machine = $machine; Type = 3; Locked = $false
    Console = @{ Display = [FakeDisplay]::new(); Mouse = $mouse }
}
$machine | Add-Member ScriptMethod LockMachine {
    param($link, $kind)
    if ($kind -ne 1 -or $link.Locked) { throw 'lock' }
    $link.Locked = $true
}
$session | Add-Member ScriptMethod UnlockMachine { $this.Locked = $false }

function Test-VirtualPcRefusal {
    param($Expected, $Column = 0, $Row = 0)
    try {
        Invoke-VirtualPcClick $machine $session $script:fakeId $Column $Row
        throw 'Expected refusal'
    } catch {
        if ($_.Exception.Message -notmatch $Expected) { throw }
    }
    if ($session.Locked) { throw 'Session still locked' }
}

Test-VirtualPcRefusal 'bounds' 800 0
Test-VirtualPcRefusal 'bounds' 0 600
Test-VirtualPcRefusal 'bounds' 99 -1
$mouse.AbsoluteSupported = $false
Test-VirtualPcRefusal 'position'
$mouse.AbsoluteSupported = $true
$machine.GraphicsAdapter.MonitorCount = 2
Test-VirtualPcRefusal 'display'
$machine.GraphicsAdapter.MonitorCount = 1
$session.Type = 1
Test-VirtualPcRefusal 'state'
$session.Type = 3
$machine.Name = 'WINDOWS'
Test-VirtualPcRefusal 'target'
$machine.Name = 'Simulateur'
$probe = Invoke-VirtualPcClick $machine $session $script:fakeId 0 0 -ReadOnly
if ($probe.clic -or $mouse.Recorded.Count -or $session.Locked) { throw 'Read-only check' }
$ok = Invoke-VirtualPcClick $machine $session $script:fakeId 799 599
if (!$ok.clic -or $session.Locked -or ($mouse.Recorded -join ',') -ne '800 600 0 0 1,800 600 0 0 0') {
    throw 'Click or release failed'
}
$mouse.Fail = $true
Test-VirtualPcRefusal 'mouse'
if ($mouse.Recorded[-1] -ne '1 1 0 0 0') { throw 'Missing release after error' }
Write-Output 'OK'
