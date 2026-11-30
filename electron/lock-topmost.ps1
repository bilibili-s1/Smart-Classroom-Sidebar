# 锁屏置顶守护：把锁屏窗口提到最上层，并清除其它进程的 TOPMOST 标记，
# 确保没有任何窗口（包括别的置顶悬浮球）盖在锁屏之上。退出时按记录还原。
#
# 用法：
#   lock-topmost.ps1 -Hwnd 123456 -StateFile "C:\temp\lock-topmost.json"   # 常驻守护
#   lock-topmost.ps1 -Restore "C:\temp\lock-topmost.json"                    # 还原被清除的 TOPMOST

param(
  [int]$Hwnd = 0,
  [string]$StateFile = '',
  [string]$Restore = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

if (-not ('LockNative' -as [type])) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class LockNative {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
  public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

  [DllImport("user32.dll", EntryPoint = "SetWindowLongW")]
  public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
}
"@
}

$HWND_TOPMOST = [IntPtr](-1)
$SWP_NOMOVE = 0x0002
$SWP_NOSIZE = 0x0001
$SWP_SHOWWINDOW = 0x0040
$SWP_NOACTIVATE = 0x0010
$GWL_EXSTYLE = -20
$WS_EX_TOPMOST = 0x00000008
$MY_PID = $PID

if ($Restore) {
  # 还原守护期间被清除的 TOPMOST 样式。
  try {
    if (Test-Path -LiteralPath $Restore) {
      $raw = Get-Content -LiteralPath $Restore -Raw
      if ($raw) {
        $saved = $raw | ConvertFrom-Json
        foreach ($entry in $saved.PSObject.Properties) {
          $handle = [IntPtr][int64]$entry.Name
          $style = [int]$entry.Value
          if ([LockNative]::IsWindowVisible($handle)) {
            [void][LockNative]::SetWindowLong($handle, $GWL_EXSTYLE, $style)
          }
        }
      }
      Remove-Item -LiteralPath $Restore -Force -ErrorAction SilentlyContinue
    }
  } catch {
    # 还原失败不影响主流程。
  }
  exit 0
}

if ($Hwnd -le 0) { exit 0 }

$demoted = @{}

function Save-State {
  if (-not $StateFile) { return }
  try {
    $map = [ordered]@{}
    foreach ($key in $demoted.Keys) { $map[[string]$key] = $demoted[$key] }
    $map | ConvertTo-Json -Compress | Set-Content -LiteralPath $StateFile -Encoding UTF8
  } catch {
    # 写文件失败不影响置顶。
  }
}

function Demote-OtherWindows {
  $callback = [LockNative+EnumWindowsProc]{
    param($handle, $lParam)
    try {
      if (-not [LockNative]::IsWindowVisible($handle)) { return $true }
      $pidValue = [uint32]0
      [void][LockNative]::GetWindowThreadProcessId($handle, [ref]$pidValue)
      if ($pidValue -eq $MY_PID) { return $true }
      $style = [LockNative]::GetWindowLong($handle, $GWL_EXSTYLE)
      if (($style -band $WS_EX_TOPMOST) -ne 0) {
        $key = [string][int64]$handle
        if (-not $demoted.ContainsKey($key)) { $demoted[$key] = $style }
        [void][LockNative]::SetWindowLong($handle, $GWL_EXSTYLE, ($style -band (-bnot $WS_EX_TOPMOST)))
      }
    } catch {
      # 单个窗口失败不影响其它窗口。
    }
    return $true
  }
  [void][LockNative]::EnumWindows($callback, [IntPtr]::Zero)
}

while ($true) {
  try {
    $handle = [IntPtr]$Hwnd
    if ([LockNative]::IsWindowVisible($handle)) {
      [void][LockNative]::SetWindowPos($handle, $HWND_TOPMOST, 0, 0, 0, 0,
        ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_SHOWWINDOW -bor $SWP_NOACTIVATE))
    }
    Demote-OtherWindows
    Save-State
  } catch {
    # 单次循环失败继续下一轮。
  }
  Start-Sleep -Milliseconds 1200
}
