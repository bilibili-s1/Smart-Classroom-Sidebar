$ErrorActionPreference = 'Stop'
try {
  $source = @'
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public static class ClassroomLockKeyboardHook
{
    private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);
    private static LowLevelKeyboardProc callback = HookCallback;
    private static IntPtr hookId = IntPtr.Zero;

    [StructLayout(LayoutKind.Sequential)]
    private struct KbdLlHookStruct
    {
        public uint vkCode;
        public uint scanCode;
        public uint flags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);
    [DllImport("user32.dll")]
    private static extern bool UnhookWindowsHookEx(IntPtr hhk);
    [DllImport("user32.dll")]
    private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll")]
    private static extern IntPtr GetModuleHandle(string lpModuleName);
    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int vKey);

    private static bool IsDown(int key)
    {
        return (GetAsyncKeyState(key) & 0x8000) != 0;
    }

    public static void Start()
    {
        hookId = SetWindowsHookEx(13, callback, GetModuleHandle(null), 0);
        if (hookId == IntPtr.Zero) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        Console.WriteLine("READY");
        Console.Out.Flush();
        Application.Run();
    }

    private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            var key = (KbdLlHookStruct)Marshal.PtrToStructure(lParam, typeof(KbdLlHookStruct));
            bool control = IsDown(0x11);
            bool shift = IsDown(0x10);
            bool alt = IsDown(0x12);
            bool windows = IsDown(0x5B) || IsDown(0x5C);
            uint vk = key.vkCode;

            if (control && shift && alt && vk == 0x42)
            {
                Console.WriteLine("FORCE_EXIT");
                Console.Out.Flush();
                return (IntPtr)1;
            }

            bool blocked =
                (alt && (vk == 0x09 || vk == 0x73 || vk == 0x1B || vk == 0x20)) ||
                (control && (vk == 0x1B || vk == 0x57 || vk == 0x0D)) ||
                windows ||
                (control && shift && vk == 0x1B);

            if (blocked) return (IntPtr)1;
        }
        return CallNextHookEx(hookId, nCode, wParam, lParam);
    }
}
'@
  Add-Type -TypeDefinition $source -ReferencedAssemblies System.Windows.Forms
  [ClassroomLockKeyboardHook]::Start()
}
catch {
  [Console]::Out.WriteLine("ERROR: $($_.Exception.Message)")
  [Console]::Out.Flush()
  exit 1
}
