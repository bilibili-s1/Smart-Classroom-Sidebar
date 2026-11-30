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

    // Win 键在 WH_KEYBOARD_LL 回调里用 GetAsyncKeyState 读不到按下状态，
    // 必须按 vkCode + 消息类型自行维护；参考 build_apps/locker.py 的做法。
    private static bool winDown = false;
    private static DateTime lastEmergency = DateTime.MinValue;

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
        if (nCode == 0)
        {
            var key = (KbdLlHookStruct)Marshal.PtrToStructure(lParam, typeof(KbdLlHookStruct));
            int msg = wParam.ToInt32();
            bool down = msg == 0x0100 || msg == 0x0104; // WM_KEYDOWN / WM_SYSKEYDOWN
            bool up = msg == 0x0101 || msg == 0x0105;   // WM_KEYUP / WM_SYSKEYUP
            uint vk = key.vkCode;

            // Win 键必须用 vkCode 自行维护状态，GetAsyncKeyState 对 VK_LWIN/VK_RWIN 无效。
            if (vk == 0x5B || vk == 0x5C) winDown = down;

            if (down)
            {
                bool control = IsDown(0x11);
                bool shift = IsDown(0x10);
                // LLKHF_ALTDOWN 比 GetAsyncKeyState 更可靠。
                bool alt = IsDown(0x12) || (key.flags & 0x20) != 0;
                bool windows = winDown || vk == 0x5B || vk == 0x5C;

                if (control && shift && alt && vk == 0x42)
                {
                    var now = DateTime.Now;
                    if ((now - lastEmergency).TotalSeconds > 1.0)
                    {
                        lastEmergency = now;
                        Console.WriteLine("FORCE_EXIT");
                        Console.Out.Flush();
                    }
                    return (IntPtr)1;
                }

                // 吞掉 Win 键自身按下，Win+D / Win+L / Win+R / Win+E / Win+Tab 等组合全部失效。
                bool blocked =
                    windows ||
                    (alt && (vk == 0x09 || vk == 0x73 || vk == 0x1B || vk == 0x20)) ||
                    (control && (vk == 0x1B || vk == 0x57 || vk == 0x0D)) ||
                    (control && shift && vk == 0x1B);

                if (blocked) return (IntPtr)1;
            }
            // keyup 只更新状态，正常放行，避免按键卡住。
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
