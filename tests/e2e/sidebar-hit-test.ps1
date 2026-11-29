param([long] $Handle, [string] $Points, [switch] $Click)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class SidebarHit {
  public struct Point { public int X, Y; }
  [DllImport("user32")] public static extern bool SetProcessDPIAware();
  [DllImport("user32")] public static extern bool GetClientRect(IntPtr h, [Out] int[] r);
  [DllImport("user32")] public static extern bool ClientToScreen(IntPtr h, ref Point p);
  [DllImport("user32")] public static extern IntPtr WindowFromPoint(Point p);
  [DllImport("user32")] public static extern IntPtr GetAncestor(IntPtr h, uint kind);
  [DllImport("user32")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32")] public static extern bool GetCursorPos(out Point p);
  [DllImport("user32")] public static extern void mouse_event(uint flags,uint x,uint y,uint data,UIntPtr extra);
}
'@
[void][SidebarHit]::SetProcessDPIAware()
$rect = [int[]](0,0,0,0)
if (!([SidebarHit]::GetClientRect($Handle,$rect))) { throw 'Invalid overlay handle' }
$hits = foreach ($pair in $Points.Split(';')) {
  $xy = $pair.Split(',')
  $p = New-Object SidebarHit+Point
  $p.X = [int]([double]$xy[0] * $rect[2])
  $p.Y = [int]([double]$xy[1] * $rect[3])
  if (!([SidebarHit]::ClientToScreen($Handle,[ref]$p))) { throw 'Invalid client coordinates' }
  $hit = [SidebarHit]::GetAncestor([SidebarHit]::WindowFromPoint($p),2).ToInt64() -eq $Handle
  if ($Click) {
    if (!$hit) { throw 'Target button is not hit-testable; refusing to click another application' }
    $prior = New-Object SidebarHit+Point
    if (![SidebarHit]::GetCursorPos([ref]$prior)) { throw 'Cursor unavailable' }
    try {
      if (![SidebarHit]::SetCursorPos($p.X,$p.Y)) { throw 'Cannot position test cursor' }
      Start-Sleep -Milliseconds 60
      $actual = New-Object SidebarHit+Point
      if (![SidebarHit]::GetCursorPos([ref]$actual) -or $actual.X -ne $p.X -or $actual.Y -ne $p.Y -or [SidebarHit]::GetAncestor([SidebarHit]::WindowFromPoint($actual),2).ToInt64() -ne $Handle) { throw 'Test target changed' }
      [SidebarHit]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
      [SidebarHit]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
    } finally { [void][SidebarHit]::SetCursorPos($prior.X,$prior.Y) }
  }
  $hit
}
ConvertTo-Json -InputObject @($hits) -Compress
