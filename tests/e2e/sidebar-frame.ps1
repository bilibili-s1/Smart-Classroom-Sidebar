param([long] $Handle)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class SidebarFrame {
  [DllImport("user32")] public static extern bool SetProcessDPIAware();
  [DllImport("user32")] public static extern int GetWindowLong(IntPtr hwnd, int index);
  [DllImport("user32", CharSet=CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr hwnd);
  [DllImport("user32")] public static extern bool GetWindowRect(IntPtr hwnd, [Out] int[] rect);
  [DllImport("user32")] public static extern bool ClientToScreen(IntPtr hwnd, [In, Out] int[] point);
}
'@
[void][SidebarFrame]::SetProcessDPIAware()
$rect = [int[]](0,0,0,0)
$point = [int[]](0,0)
if (!([SidebarFrame]::GetWindowRect($Handle,$rect)) -or !([SidebarFrame]::ClientToScreen($Handle,$point))) { throw 'Invalid sidebar window' }
# Sample the middle of the physical top edge, away from the actual sidebar.
$bitmap = New-Object Drawing.Bitmap 380,28
$graphics = [Drawing.Graphics]::FromImage($bitmap)
try {
  $graphics.CopyFromScreen([int](($rect[0]+$rect[2])/2),$rect[1]+1,0,0,$bitmap.Size)
  $white = 0
  for ($y=0; $y -lt $bitmap.Height; $y++) {
    for ($x=0; $x -lt $bitmap.Width; $x++) {
      $pixel=$bitmap.GetPixel($x,$y)
      if ($pixel.R -ge 245 -and $pixel.G -ge 245 -and $pixel.B -ge 245) { $white++ }
    }
  }
  @{ caption=([SidebarFrame]::GetWindowLong($Handle,-16) -band 0xC00000); titleLength=[SidebarFrame]::GetWindowTextLength($Handle); inset=$point[1]-$rect[1]; whiteFraction=$white/($bitmap.Width*$bitmap.Height) } | ConvertTo-Json -Compress
} finally { $graphics.Dispose(); $bitmap.Dispose() }
