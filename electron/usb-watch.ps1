# Enumerate removable disks with the Windows API: GetLogicalDrives + GetDriveType + GetVolumeInformation.
# Switches:
#   -Once        enumerate once and exit (startup / manual refresh)
#   -IntervalMs  poll interval for the resident watch mode (milliseconds)
# Output: one JSON array per line with driveLetter / volumeLabel / serialNumber / fileSystem /
#         driveType / registerable / reason. Reason is an ASCII code; the UI maps it to Chinese.

param(
  [switch]$Once,
  [int]$IntervalMs = 1500
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

if (-not ('UsbNative' -as [type])) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class UsbNative {
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern uint GetLogicalDrives();

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool GetVolumeInformation(
    string rootPathName,
    StringBuilder volumeNameBuffer,
    uint volumeNameSize,
    out uint volumeSerialNumber,
    out uint maximumComponentLength,
    out uint fileSystemFlags,
    StringBuilder fileSystemNameBuffer,
    uint fileSystemNameSize);

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern uint GetDriveType(string rootPathName);
}
"@
}

function Get-UsbDriveInfo {
  $result = @()
  $mask = [UsbNative]::GetLogicalDrives()
  for ($index = 0; $index -lt 26; $index++) {
    if (($mask -band (1 -shl $index)) -eq 0) { continue }
    $letter = [char]([int][char]'A' + $index)
    $root = "$letter`:\"
    $driveType = [UsbNative]::GetDriveType($root)
    if ($driveType -ne 2) { continue }
    $label = New-Object System.Text.StringBuilder 261
    $fileSystem = New-Object System.Text.StringBuilder 261
    $serial = [uint32]0
    $maxComponent = [uint32]0
    $flags = [uint32]0
    $ok = [UsbNative]::GetVolumeInformation($root, $label, 261, [ref]$serial, [ref]$maxComponent, [ref]$flags, $fileSystem, 261)
    $volumeLabel = if ($ok) { $label.ToString().Trim() } else { '' }
    $serialText = if ($ok) { $serial.ToString('X8') } else { '' }
    $fsText = if ($ok) { $fileSystem.ToString().Trim() } else { '' }
    $drive = "$letter`:"
    $registerable = ($drive -ne 'C:') -and ($drive -ne 'D:')
    $reason = ''
    if (-not $registerable) { $reason = 'SYSTEM_DRIVE' }
    elseif ((-not $volumeLabel) -and (-not $serialText)) { $reason = 'NO_IDENTITY' }
    $result += [PSCustomObject]@{
      driveLetter  = $drive
      volumeLabel  = $volumeLabel
      serialNumber = $serialText
      fileSystem   = $fsText
      driveType    = 'REMOVABLE'
      registerable = $registerable
      reason       = $reason
    }
  }
  return $result
}

function Write-UsbSnapshot {
  $drives = @(Get-UsbDriveInfo)
  ConvertTo-Json -InputObject @($drives) -Compress -Depth 4 | Write-Output
}

if ($Once) {
  Write-UsbSnapshot
  exit 0
}

$previous = ''
while ($true) {
  try {
    $drives = @(Get-UsbDriveInfo)
    $json = ConvertTo-Json -InputObject @($drives) -Compress -Depth 4
    if ($json -ne $previous) {
      $previous = $json
      Write-Output $json
    }
  } catch {
    Write-Output '[]'
  }
  Start-Sleep -Milliseconds $IntervalMs
}
