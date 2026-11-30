# 安全弹出可移动磁盘（U 盘）。通过 Shell.Application 的"弹出"动词实现，
# 不删除任何文件；找不到可移动盘时输出 0。

param(
  [string]$DriveLetter = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

try {
  $shell = New-Object -ComObject Shell.Application
  $items = $shell.NameSpace(17).Items()
  $ejected = 0
  foreach ($item in $items) {
    $path = [string]$item.Path
    if ($path -notmatch '^([A-Za-z]):\\$') { continue }
    $letter = $Matches[1].ToUpper() + ':'
    if ($DriveLetter -and $letter -ne $DriveLetter.ToUpper()) { continue }
    $done = $false
    try {
      foreach ($verb in $item.Verbs()) {
        $name = [string]$verb.Name
        if ($name -match 'Eject|弹出|安全删除|D eject') {
          $verb.DoIt()
          $done = $true
          break
        }
      }
    } catch {
      $done = $false
    }
    if (-not $done) {
      try { $item.InvokeVerb('Eject'); $done = $true } catch { $done = $false }
    }
    if ($done) { $ejected += 1 }
  }
  Write-Output ([string]$ejected)
} catch {
  Write-Output '0'
}
exit 0
