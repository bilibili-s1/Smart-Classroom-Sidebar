# PowerPoint 放映控制：
#   -Mode detect  输出 1 表示当前有幻灯片放映窗口，0 表示没有
#   -Mode exit    向放映窗口发送 ESC 结束放映
# 幻灯片放映窗口的窗口类名固定为 screenClass。

param(
  [ValidateSet('detect', 'exit')]
  [string]$Mode = 'detect'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

if (-not ('PptNative' -as [type])) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class PptNative {
  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
}
"@
}

$handle = [PptNative]::FindWindow('screenClass', $null)

if ($Mode -eq 'detect') {
  if ($handle -ne [IntPtr]::Zero) { Write-Output '1' } else { Write-Output '0' }
  exit 0
}

if ($handle -eq [IntPtr]::Zero) {
  Write-Output '0'
  exit 0
}

$WM_KEYDOWN = 0x0100
$WM_KEYUP = 0x0101
$VK_ESCAPE = 0x1B
[void][PptNative]::PostMessage($handle, $WM_KEYDOWN, [IntPtr]$VK_ESCAPE, [IntPtr]::Zero)
[void][PptNative]::PostMessage($handle, $WM_KEYUP, [IntPtr]$VK_ESCAPE, [IntPtr]::Zero)
Write-Output '1'
exit 0
