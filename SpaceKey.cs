using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace SpaceKey
{
    internal struct ShortcutConfig
    {
        public int TriggerVk;
        public bool NeedCtrl;
        public bool NeedAlt;
        public bool NeedShift;

        public bool HasModifiers
        {
            get { return NeedCtrl || NeedAlt || NeedShift; }
        }

        public bool Matches(ShortcutConfig other)
        {
            return TriggerVk == other.TriggerVk &&
                   NeedCtrl == other.NeedCtrl &&
                   NeedAlt == other.NeedAlt &&
                   NeedShift == other.NeedShift;
        }

        public override string ToString()
        {
            var parts = new List<string>();
            if (NeedCtrl) parts.Add("Ctrl");
            if (NeedAlt) parts.Add("Alt");
            if (NeedShift) parts.Add("Shift");
            parts.Add(KeyNaming.GetKeyName(TriggerVk));
            return string.Join(" + ", parts.ToArray());
        }
    }

    internal static class KeyNaming
    {
        public const int VK_BACK = 0x08;
        public const int VK_TAB = 0x09;
        public const int VK_RETURN = 0x0D;
        public const int VK_SHIFT = 0x10;
        public const int VK_CONTROL = 0x11;
        public const int VK_MENU = 0x12;
        public const int VK_CAPITAL = 0x14;
        public const int VK_ESCAPE = 0x1B;
        public const int VK_SPACE = 0x20;
        public const int VK_INSERT = 0x2D;
        public const int VK_DELETE = 0x2E;
        public const int VK_LWIN = 0x5B;
        public const int VK_RWIN = 0x5C;
        public const int VK_APPS = 0x5D;
        public const int VK_LSHIFT = 0xA0;
        public const int VK_RSHIFT = 0xA1;
        public const int VK_LCONTROL = 0xA2;
        public const int VK_RCONTROL = 0xA3;
        public const int VK_LMENU = 0xA4;
        public const int VK_RMENU = 0xA5;
        public const int VK_OEM_1 = 0xBA;      // ;:
        public const int VK_OEM_2 = 0xBF;      // /?
        public const int VK_OEM_3 = 0xC0;      // `~
        public const int VK_OEM_4 = 0xDB;      // [{
        public const int VK_OEM_5 = 0xDC;      // \|
        public const int VK_OEM_6 = 0xDD;      // ]}
        public const int VK_OEM_7 = 0xDE;      // '"
        public const int VK_MASK = 0xE8;       // Unassigned mask key for Alt menu suppression

        public static bool IsModifierKey(int vk)
        {
            return vk == VK_SHIFT || vk == VK_LSHIFT || vk == VK_RSHIFT ||
                   vk == VK_CONTROL || vk == VK_LCONTROL || vk == VK_RCONTROL ||
                   vk == VK_MENU || vk == VK_LMENU || vk == VK_RMENU ||
                   vk == VK_LWIN || vk == VK_RWIN;
        }

        public static string GetKeyName(int vk)
        {
            switch (vk)
            {
                case VK_RMENU: return "Right Alt";
                case VK_LMENU: return "Left Alt";
                case VK_RCONTROL: return "Right Ctrl";
                case VK_LCONTROL: return "Left Ctrl";
                case VK_RSHIFT: return "Right Shift";
                case VK_LSHIFT: return "Left Shift";
                case VK_LWIN: return "Left Win";
                case VK_RWIN: return "Right Win";
                case VK_CAPITAL: return "CapsLock";
                case VK_INSERT: return "Insert";
                case VK_DELETE: return "Delete";
                case VK_BACK: return "Backspace";
                case VK_TAB: return "Tab";
                case VK_RETURN: return "Enter";
                case VK_APPS: return "Menu";
                case VK_OEM_1: return ";";
                case VK_OEM_2: return "/";
                case VK_OEM_3: return "`";
                case VK_OEM_4: return "[";
                case VK_OEM_5: return "\\";
                case VK_OEM_6: return "]";
                case VK_OEM_7: return "'";
                default:
                    if (vk >= 0x70 && vk <= 0x87)
                        return "F" + (vk - 0x6F);
                    if (vk >= 0x30 && vk <= 0x39)
                        return ((char)vk).ToString();
                    if (vk >= 0x41 && vk <= 0x5A)
                        return ((char)vk).ToString();
                    return ((Keys)vk).ToString();
            }
        }
    }

    internal sealed class SpaceKeyApp : ApplicationContext
    {
        private const int WH_KEYBOARD_LL = 13;
        private const int WM_KEYDOWN = 0x0100;
        private const int WM_KEYUP = 0x0101;
        private const int WM_SYSKEYDOWN = 0x0104;
        private const int WM_SYSKEYUP = 0x0105;
        private const uint LLKHF_INJECTED = 0x10;
        private const uint INPUT_KEYBOARD = 1;
        private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
        private const uint KEYEVENTF_KEYUP = 0x0002;
        private const int ALTGR_LCTRL_SCANCODE = 0x21D;

        private const string RunRegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string AppName = "SpaceKey";

        private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        private struct KBDLLHOOKSTRUCT
        {
            public uint vkCode;
            public uint scanCode;
            public uint flags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct INPUT
        {
            public uint type;
            public INPUTUNION U;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct INPUTUNION
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HARDWAREINPUT
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll")]
        private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")]
        private static extern uint MapVirtualKey(uint uCode, uint uMapType);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DestroyIcon(IntPtr hIcon);

        private readonly LowLevelKeyboardProc _hookProc;
        private IntPtr _hookId = IntPtr.Zero;
        private readonly NotifyIcon _trayIcon;
        private readonly Icon _activeIcon;
        private readonly Icon _pausedIcon;
        private readonly ToolStripMenuItem _enabledItem;
        private readonly ToolStripMenuItem _startupItem;
        private readonly ToolStripMenuItem _customItem;
        private readonly List<PresetEntry> _presetItems = new List<PresetEntry>();
        private readonly Control _uiDispatcher;
        private System.Windows.Forms.Timer _startupDialogTimer;
        private RegisteredWaitHandle _quitWaitRegistration;
        private bool _exiting = false;

        private ShortcutConfig _shortcut;
        private bool _enabled = true;
        private bool _comboActive = false;
        private bool _swallowAltGrLCtrlUp = false;

        // Capture mode fields for the custom shortcut recorder
        private volatile bool _capturing = false;
        private int _capturePendingModifierVk = 0;
        private CaptureForm _captureForm;

        private sealed class PresetEntry
        {
            public ShortcutConfig Config;
            public ToolStripMenuItem MenuItem;
        }

        private static readonly string ConfigDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            AppName);

        private static readonly string ConfigPath = Path.Combine(ConfigDir, "config.txt");

        private static readonly ShortcutConfig[] Presets = new[]
        {
            new ShortcutConfig { TriggerVk = KeyNaming.VK_RMENU },
            new ShortcutConfig { TriggerVk = KeyNaming.VK_CAPITAL },
            new ShortcutConfig { TriggerVk = KeyNaming.VK_RCONTROL },
            new ShortcutConfig { TriggerVk = KeyNaming.VK_INSERT },
            new ShortcutConfig { TriggerVk = KeyNaming.VK_OEM_2, NeedCtrl = true },
            new ShortcutConfig { TriggerVk = KeyNaming.VK_OEM_2, NeedAlt = true },
            new ShortcutConfig { TriggerVk = KeyNaming.VK_BACK, NeedShift = true },
        };

        public SpaceKeyApp(bool showStartupTip, EventWaitHandle quitEvent)
        {
            _hookProc = HookCallback;
            _shortcut = LoadConfig();

            _uiDispatcher = new Control();
            _uiDispatcher.CreateControl();

            _activeIcon = CreateTrayIcon(true);
            _pausedIcon = CreateTrayIcon(false);

            var menu = new ContextMenuStrip();

            _enabledItem = new ToolStripMenuItem("Enabled", null, OnToggleEnabled);
            _enabledItem.Checked = true;
            menu.Items.Add(_enabledItem);
            menu.Items.Add(new ToolStripSeparator());

            var presetsHeader = new ToolStripMenuItem("Shortcut -> Space");
            presetsHeader.Enabled = false;
            menu.Items.Add(presetsHeader);

            foreach (var preset in Presets)
            {
                var captured = preset;
                var item = new ToolStripMenuItem(captured + "  ->  Space", null, delegate
                {
                    SetShortcut(captured);
                });
                menu.Items.Add(item);
                _presetItems.Add(new PresetEntry { Config = captured, MenuItem = item });
            }

            _customItem = new ToolStripMenuItem("Custom Shortcut...", null, OnCustomShortcut);
            menu.Items.Add(_customItem);

            menu.Items.Add(new ToolStripSeparator());

            _startupItem = new ToolStripMenuItem("Run at Windows Startup", null, OnToggleStartup);
            _startupItem.Checked = IsStartupEnabled();
            menu.Items.Add(_startupItem);

            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(new ToolStripMenuItem("Exit", null, OnExit));

            _trayIcon = new NotifyIcon
            {
                Icon = _activeIcon,
                ContextMenuStrip = menu,
                Visible = true
            };
            _trayIcon.DoubleClick += OnToggleEnabled;

            UpdateMenuChecks();
            InstallHook();

            if (quitEvent != null)
            {
                _quitWaitRegistration = ThreadPool.RegisterWaitForSingleObject(
                    quitEvent,
                    delegate
                    {
                        if (!_exiting && _uiDispatcher != null && !_uiDispatcher.IsDisposed)
                        {
                            try
                            {
                                _uiDispatcher.BeginInvoke((Action)ExitThread);
                            }
                            catch
                            {
                            }
                        }
                    },
                    null,
                    -1,
                    true);
            }

            if (showStartupTip)
            {
                _trayIcon.ShowBalloonTip(
                    4000,
                    "SpaceKey is running",
                    "Press " + _shortcut + " anywhere to type a Space. Right-click this tray icon to change the shortcut.",
                    ToolTipIcon.Info);

                // Show modal dialog after Application.Run enters its message loop
                _startupDialogTimer = new System.Windows.Forms.Timer { Interval = 50 };
                _startupDialogTimer.Tick += delegate
                {
                    if (_startupDialogTimer != null)
                    {
                        _startupDialogTimer.Stop();
                        _startupDialogTimer.Dispose();
                        _startupDialogTimer = null;
                    }

                    if (_exiting) return;

                    MessageBox.Show(
                        "SpaceKey is now running in the system tray.\n\n" +
                        "Active shortcut: " + _shortcut + " -> Space\n\n" +
                        "Reminder: If the shortcut does not take effect immediately (for example, if Right Alt still shifts focus to the menu bar when launched from a script or background tool), launch SpaceKey.exe directly from File Explorer, or sign out / reboot Windows so it starts in your interactive desktop session.",
                        "SpaceKey Started",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information);

                    // If user exited via tray menu while the modal dialog was open, exit Application.Run cleanly
                    if (_exiting)
                    {
                        base.ExitThreadCore();
                    }
                };
                _startupDialogTimer.Start();
            }
        }

        private void InstallHook()
        {
            using (var curProcess = Process.GetCurrentProcess())
            using (var curModule = curProcess.MainModule)
            {
                _hookId = SetWindowsHookEx(
                    WH_KEYBOARD_LL,
                    _hookProc,
                    GetModuleHandle(curModule.ModuleName),
                    0);
            }

            if (_hookId == IntPtr.Zero)
            {
                MessageBox.Show(
                    "Failed to install system-wide keyboard hook.",
                    AppName,
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
            }
        }

        private IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                var info = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
                if ((info.flags & LLKHF_INJECTED) != 0)
                {
                    return CallNextHookEx(_hookId, nCode, wParam, lParam);
                }

                int msg = wParam.ToInt32();
                bool isKeyDown = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
                bool isKeyUp = msg == WM_KEYUP || msg == WM_SYSKEYUP;
                int vk = (int)info.vkCode;

                if (_capturing)
                {
                    return HandleCaptureKey(vk, isKeyDown, isKeyUp, info.scanCode, nCode, wParam, lParam);
                }

                if (_enabled)
                {
                    if (!_shortcut.HasModifiers)
                    {
                        // Handle synthetic Left Ctrl injected by Windows on AltGr layouts when Right Alt is pressed
                        if (_shortcut.TriggerVk == KeyNaming.VK_RMENU &&
                            vk == KeyNaming.VK_LCONTROL &&
                            info.scanCode == ALTGR_LCTRL_SCANCODE)
                        {
                            if (isKeyDown)
                            {
                                _swallowAltGrLCtrlUp = true;
                                return (IntPtr)1;
                            }
                            if (isKeyUp && _swallowAltGrLCtrlUp)
                            {
                                _swallowAltGrLCtrlUp = false;
                                return (IntPtr)1;
                            }
                        }

                        if (vk == _shortcut.TriggerVk)
                        {
                            if (isKeyDown)
                            {
                                SendSingleKey(KeyNaming.VK_SPACE, false);
                                return (IntPtr)1;
                            }
                            if (isKeyUp)
                            {
                                SendSingleKey(KeyNaming.VK_SPACE, true);
                                return (IntPtr)1;
                            }
                        }
                    }
                    else
                    {
                        if (vk == _shortcut.TriggerVk)
                        {
                            if (isKeyDown)
                            {
                                bool ctrl = IsVirtualKeyDown(KeyNaming.VK_CONTROL);
                                bool alt = IsVirtualKeyDown(KeyNaming.VK_MENU);
                                bool shift = IsVirtualKeyDown(KeyNaming.VK_SHIFT);

                                if (ctrl == _shortcut.NeedCtrl &&
                                    alt == _shortcut.NeedAlt &&
                                    shift == _shortcut.NeedShift)
                                {
                                    _comboActive = true;
                                    SendSpaceForCombo();
                                    return (IntPtr)1;
                                }
                            }
                            else if (isKeyUp && _comboActive)
                            {
                                _comboActive = false;
                                return (IntPtr)1;
                            }
                        }
                    }
                }
            }

            return CallNextHookEx(_hookId, nCode, wParam, lParam);
        }

        private IntPtr HandleCaptureKey(int vk, bool isKeyDown, bool isKeyUp, uint scanCode, int nCode, IntPtr wParam, IntPtr lParam)
        {
            // Ignore synthetic AltGr LControl during capture as well
            if (vk == KeyNaming.VK_LCONTROL && scanCode == ALTGR_LCTRL_SCANCODE)
            {
                return (IntPtr)1;
            }

            if (isKeyDown)
            {
                if (vk == KeyNaming.VK_ESCAPE)
                {
                    _capturePendingModifierVk = 0;
                    if (_captureForm != null && !_captureForm.IsDisposed)
                    {
                        _captureForm.BeginInvoke((Action)delegate { _captureForm.CancelCapture(); });
                    }
                    return (IntPtr)1;
                }

                if (KeyNaming.IsModifierKey(vk))
                {
                    _capturePendingModifierVk = vk;
                    return (IntPtr)1;
                }

                _capturePendingModifierVk = 0;
                var captured = new ShortcutConfig
                {
                    TriggerVk = vk,
                    NeedCtrl = IsVirtualKeyDown(KeyNaming.VK_CONTROL),
                    NeedAlt = IsVirtualKeyDown(KeyNaming.VK_MENU),
                    NeedShift = IsVirtualKeyDown(KeyNaming.VK_SHIFT)
                };

                if (_captureForm != null && !_captureForm.IsDisposed)
                {
                    _captureForm.BeginInvoke((Action)delegate { _captureForm.AcceptCaptured(captured); });
                }
                return (IntPtr)1;
            }

            if (isKeyUp && _capturePendingModifierVk == vk)
            {
                _capturePendingModifierVk = 0;
                var captured = new ShortcutConfig { TriggerVk = vk };
                if (_captureForm != null && !_captureForm.IsDisposed)
                {
                    _captureForm.BeginInvoke((Action)delegate { _captureForm.AcceptCaptured(captured); });
                }
                return (IntPtr)1;
            }

            return CallNextHookEx(_hookId, nCode, wParam, lParam);
        }

        private static bool IsVirtualKeyDown(int vk)
        {
            return (GetAsyncKeyState(vk) & 0x8000) != 0;
        }

        private static void SendSingleKey(int vk, bool keyUp)
        {
            var inputs = new INPUT[1];
            inputs[0] = CreateKeyInput(vk, keyUp);
            SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        private void SendSpaceForCombo()
        {
            var inputs = new List<INPUT>();

            bool lCtrl = _shortcut.NeedCtrl && IsVirtualKeyDown(KeyNaming.VK_LCONTROL);
            bool rCtrl = _shortcut.NeedCtrl && IsVirtualKeyDown(KeyNaming.VK_RCONTROL);
            bool lAlt = _shortcut.NeedAlt && IsVirtualKeyDown(KeyNaming.VK_LMENU);
            bool rAlt = _shortcut.NeedAlt && IsVirtualKeyDown(KeyNaming.VK_RMENU);
            bool lShift = _shortcut.NeedShift && IsVirtualKeyDown(KeyNaming.VK_LSHIFT);
            bool rShift = _shortcut.NeedShift && IsVirtualKeyDown(KeyNaming.VK_RSHIFT);

            // Prevent Windows menu activation when releasing Alt
            if (lAlt || rAlt)
            {
                inputs.Add(CreateKeyInput(KeyNaming.VK_MASK, false));
                inputs.Add(CreateKeyInput(KeyNaming.VK_MASK, true));
            }

            if (lAlt) inputs.Add(CreateKeyInput(KeyNaming.VK_LMENU, true));
            if (rAlt) inputs.Add(CreateKeyInput(KeyNaming.VK_RMENU, true));
            if (lCtrl) inputs.Add(CreateKeyInput(KeyNaming.VK_LCONTROL, true));
            if (rCtrl) inputs.Add(CreateKeyInput(KeyNaming.VK_RCONTROL, true));
            if (lShift) inputs.Add(CreateKeyInput(KeyNaming.VK_LSHIFT, true));
            if (rShift) inputs.Add(CreateKeyInput(KeyNaming.VK_RSHIFT, true));

            inputs.Add(CreateKeyInput(KeyNaming.VK_SPACE, false));
            inputs.Add(CreateKeyInput(KeyNaming.VK_SPACE, true));

            if (lShift) inputs.Add(CreateKeyInput(KeyNaming.VK_LSHIFT, false));
            if (rShift) inputs.Add(CreateKeyInput(KeyNaming.VK_RSHIFT, false));
            if (lCtrl) inputs.Add(CreateKeyInput(KeyNaming.VK_LCONTROL, false));
            if (rCtrl) inputs.Add(CreateKeyInput(KeyNaming.VK_RCONTROL, false));
            if (lAlt) inputs.Add(CreateKeyInput(KeyNaming.VK_LMENU, false));
            if (rAlt) inputs.Add(CreateKeyInput(KeyNaming.VK_RMENU, false));

            if (lAlt || rAlt)
            {
                inputs.Add(CreateKeyInput(KeyNaming.VK_MASK, false));
                inputs.Add(CreateKeyInput(KeyNaming.VK_MASK, true));
            }

            var arr = inputs.ToArray();
            SendInput((uint)arr.Length, arr, Marshal.SizeOf(typeof(INPUT)));
        }

        private static INPUT CreateKeyInput(int vk, bool keyUp)
        {
            uint flags = keyUp ? KEYEVENTF_KEYUP : 0;
            if (IsExtendedKey(vk))
            {
                flags |= KEYEVENTF_EXTENDEDKEY;
            }

            return new INPUT
            {
                type = INPUT_KEYBOARD,
                U = new INPUTUNION
                {
                    ki = new KEYBDINPUT
                    {
                        wVk = (ushort)vk,
                        wScan = (ushort)MapVirtualKey((uint)vk, 0),
                        dwFlags = flags,
                        time = 0,
                        dwExtraInfo = UIntPtr.Zero
                    }
                }
            };
        }

        private static bool IsExtendedKey(int vk)
        {
            return vk == KeyNaming.VK_RMENU ||
                   vk == KeyNaming.VK_RCONTROL ||
                   vk == KeyNaming.VK_INSERT ||
                   vk == KeyNaming.VK_DELETE ||
                   vk == KeyNaming.VK_LWIN ||
                   vk == KeyNaming.VK_RWIN ||
                   vk == KeyNaming.VK_APPS;
        }

        private void SetShortcut(ShortcutConfig config)
        {
            _shortcut = config;
            _comboActive = false;
            _swallowAltGrLCtrlUp = false;
            SaveConfig(config);
            UpdateMenuChecks();
        }

        private void UpdateMenuChecks()
        {
            bool matchedPreset = false;
            foreach (var entry in _presetItems)
            {
                bool isMatch = entry.Config.Matches(_shortcut);
                entry.MenuItem.Checked = isMatch;
                if (isMatch) matchedPreset = true;
            }

            _customItem.Checked = !matchedPreset;
            _customItem.Text = matchedPreset
                ? "Custom Shortcut..."
                : "Custom Shortcut (" + _shortcut + ")...";

            string stateText = _enabled ? "Active" : "Paused";
            string tip = "SpaceKey (" + stateText + "): " + _shortcut + " -> Space";
            if (tip.Length > 63) tip = tip.Substring(0, 63);
            _trayIcon.Text = tip;
        }

        private void OnToggleEnabled(object sender, EventArgs e)
        {
            _enabled = !_enabled;
            _enabledItem.Checked = _enabled;
            _trayIcon.Icon = _enabled ? _activeIcon : _pausedIcon;
            UpdateMenuChecks();
        }

        private void OnCustomShortcut(object sender, EventArgs e)
        {
            if (_captureForm != null && !_captureForm.IsDisposed)
            {
                _captureForm.Activate();
                return;
            }

            _captureForm = new CaptureForm(_shortcut);
            _capturePendingModifierVk = 0;
            _capturing = true;

            DialogResult result = _captureForm.ShowDialog();
            _capturing = false;
            _capturePendingModifierVk = 0;

            if (result == DialogResult.OK)
            {
                SetShortcut(_captureForm.CapturedShortcut);
            }

            _captureForm.Dispose();
            _captureForm = null;
        }

        private void OnToggleStartup(object sender, EventArgs e)
        {
            bool target = !IsStartupEnabled();
            SetStartupEnabled(target);
            _startupItem.Checked = IsStartupEnabled();
        }

        private void OnExit(object sender, EventArgs e)
        {
            ExitThread();
        }

        protected override void ExitThreadCore()
        {
            _exiting = true;

            if (_startupDialogTimer != null)
            {
                _startupDialogTimer.Stop();
                _startupDialogTimer.Dispose();
                _startupDialogTimer = null;
            }

            if (_quitWaitRegistration != null)
            {
                _quitWaitRegistration.Unregister(null);
                _quitWaitRegistration = null;
            }

            if (_hookId != IntPtr.Zero)
            {
                UnhookWindowsHookEx(_hookId);
                _hookId = IntPtr.Zero;
            }

            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
            }

            if (_activeIcon != null) _activeIcon.Dispose();
            if (_pausedIcon != null) _pausedIcon.Dispose();
            if (_uiDispatcher != null && !_uiDispatcher.IsDisposed) _uiDispatcher.Dispose();

            base.ExitThreadCore();
        }

        public static bool IsStartupEnabled()
        {
            using (var key = Registry.CurrentUser.OpenSubKey(RunRegistryPath, false))
            {
                return key != null && key.GetValue(AppName) != null;
            }
        }

        public static void SetStartupEnabled(bool enable)
        {
            using (var key = Registry.CurrentUser.OpenSubKey(RunRegistryPath, true))
            {
                if (key == null) return;
                if (enable)
                {
                    key.SetValue(AppName, "\"" + Application.ExecutablePath + "\" --quiet");
                }
                else
                {
                    key.DeleteValue(AppName, false);
                }
            }
        }

        private static ShortcutConfig LoadConfig()
        {
            var fallback = new ShortcutConfig { TriggerVk = KeyNaming.VK_RMENU };
            try
            {
                if (!File.Exists(ConfigPath)) return fallback;
                string[] parts = File.ReadAllText(ConfigPath).Trim().Split(';');
                if (parts.Length != 4) return fallback;

                int vk = int.Parse(parts[0]);
                if (vk <= 0 || vk == KeyNaming.VK_SPACE) return fallback;

                return new ShortcutConfig
                {
                    TriggerVk = vk,
                    NeedCtrl = parts[1] == "1",
                    NeedAlt = parts[2] == "1",
                    NeedShift = parts[3] == "1"
                };
            }
            catch
            {
                return fallback;
            }
        }

        private static void SaveConfig(ShortcutConfig config)
        {
            try
            {
                Directory.CreateDirectory(ConfigDir);
                string data = string.Format(
                    "{0};{1};{2};{3}",
                    config.TriggerVk,
                    config.NeedCtrl ? "1" : "0",
                    config.NeedAlt ? "1" : "0",
                    config.NeedShift ? "1" : "0");
                File.WriteAllText(ConfigPath, data);
            }
            catch
            {
            }
        }

        private static Icon CreateTrayIcon(bool active)
        {
            using (var bmp = new Bitmap(32, 32))
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);

                Color bg = active ? Color.FromArgb(30, 144, 255) : Color.FromArgb(120, 120, 120);
                using (var brush = new SolidBrush(bg))
                using (var path = CreateRoundedRect(new Rectangle(2, 2, 28, 28), 6))
                {
                    g.FillPath(brush, path);
                }

                // Draw a spacebar icon [_] in the center
                using (var pen = new Pen(Color.White, 3f))
                {
                    pen.StartCap = LineCap.Round;
                    pen.EndCap = LineCap.Round;
                    g.DrawLines(pen, new[]
                    {
                        new Point(7, 15),
                        new Point(7, 21),
                        new Point(25, 21),
                        new Point(25, 15)
                    });
                }

                IntPtr hIcon = bmp.GetHicon();
                try
                {
                    return (Icon)Icon.FromHandle(hIcon).Clone();
                }
                finally
                {
                    DestroyIcon(hIcon);
                }
            }
        }

        private static GraphicsPath CreateRoundedRect(Rectangle bounds, int radius)
        {
            int d = radius * 2;
            var path = new GraphicsPath();
            path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
            path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }
    }

    internal sealed class CaptureForm : Form
    {
        public ShortcutConfig CapturedShortcut { get; private set; }
        private readonly Label _previewLabel;
        private readonly Button _saveButton;

        public CaptureForm(ShortcutConfig current)
        {
            CapturedShortcut = current;

            Text = "Custom Space Shortcut";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            TopMost = true;
            ClientSize = new Size(340, 145);

            var prompt = new Label
            {
                Text = "Press any key or shortcut now (Esc to cancel):",
                AutoSize = false,
                TextAlign = ContentAlignment.MiddleCenter,
                Location = new Point(12, 14),
                Size = new Size(316, 24)
            };

            _previewLabel = new Label
            {
                Text = current.ToString(),
                Font = new Font("Segoe UI", 12f, FontStyle.Bold),
                BorderStyle = BorderStyle.FixedSingle,
                BackColor = SystemColors.Window,
                AutoSize = false,
                TextAlign = ContentAlignment.MiddleCenter,
                Location = new Point(24, 46),
                Size = new Size(292, 38)
            };

            _saveButton = new Button
            {
                Text = "Save",
                DialogResult = DialogResult.OK,
                Location = new Point(160, 100),
                Size = new Size(76, 28)
            };

            var cancelButton = new Button
            {
                Text = "Cancel",
                DialogResult = DialogResult.Cancel,
                Location = new Point(242, 100),
                Size = new Size(76, 28)
            };

            Controls.Add(prompt);
            Controls.Add(_previewLabel);
            Controls.Add(_saveButton);
            Controls.Add(cancelButton);
        }

        public void AcceptCaptured(ShortcutConfig captured)
        {
            if (captured.TriggerVk == KeyNaming.VK_SPACE && !captured.HasModifiers)
            {
                return;
            }
            CapturedShortcut = captured;
            _previewLabel.Text = captured.ToString();
        }

        public void CancelCapture()
        {
            DialogResult = DialogResult.Cancel;
            Close();
        }
    }

    internal static class Program
    {
        private const string SingleInstanceMutexName = @"Local\SpaceKey_SingleInstance_9B3FA05C";
        private const string ElevatedMarkerMutexName = @"Local\SpaceKey_Elevated_9B3FA05C";
        private const string QuitEventName = @"Local\SpaceKey_QuitEvent_9B3FA05C";

        [STAThread]
        private static void Main(string[] args)
        {
            bool enableStartup = false;
            bool quiet = false;
            foreach (string arg in args)
            {
                if (string.Equals(arg, "--enable-startup", StringComparison.OrdinalIgnoreCase))
                    enableStartup = true;
                else if (string.Equals(arg, "--quiet", StringComparison.OrdinalIgnoreCase))
                    quiet = true;
            }

            bool isElevated = IsCurrentProcessElevated();
            bool createdNew;
            bool accessDenied;
            Mutex instanceMutex = CreateOrOpenMutex(SingleInstanceMutexName, true, out createdNew, out accessDenied);
            bool ownsMutex = createdNew;

            try
            {
                if (!ownsMutex)
                {
                    // If launching as Administrator while a standard instance is running, ask it to exit and take over
                    if (isElevated && !accessDenied && instanceMutex != null && !IsNamedMutexPresent(ElevatedMarkerMutexName))
                    {
                        if (SignalExistingInstanceToQuit())
                        {
                            try
                            {
                                ownsMutex = instanceMutex.WaitOne(2500);
                            }
                            catch (AbandonedMutexException)
                            {
                                ownsMutex = true;
                            }
                        }
                    }
                }

                if (!ownsMutex)
                {
                    if (!quiet)
                    {
                        bool elevatedRunning = accessDenied || IsNamedMutexPresent(ElevatedMarkerMutexName);
                        string msg = elevatedRunning
                            ? "SpaceKey is already running as Administrator in the system tray.\n\nRight-click the blue spacebar icon near the clock to change shortcuts, pause, or exit."
                            : (isElevated
                                ? "SpaceKey is already running in the system tray.\n\nPlease right-click the blue spacebar icon near the clock and choose Exit before launching as Administrator."
                                : "SpaceKey is already running in the system tray.\n\nRight-click the blue spacebar icon near the clock to change shortcuts, pause, or exit.");

                        MessageBox.Show(msg, "SpaceKey", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    }
                    return;
                }

                // Only update Startup registration after winning the single-instance lock
                if (enableStartup)
                {
                    SpaceKeyApp.SetStartupEnabled(true);
                }

                Mutex elevatedMarker = null;
                EventWaitHandle quitEvent = null;
                try
                {
                    if (isElevated)
                    {
                        bool dummyCreated;
                        bool dummyDenied;
                        elevatedMarker = CreateOrOpenMutex(ElevatedMarkerMutexName, true, out dummyCreated, out dummyDenied);
                    }

                    quitEvent = CreateCurrentUserQuitEvent();
                    if (quitEvent != null)
                    {
                        quitEvent.Reset();
                    }

                    Application.EnableVisualStyles();
                    Application.SetCompatibleTextRenderingDefault(false);
                    Application.Run(new SpaceKeyApp(!quiet, quitEvent));
                }
                finally
                {
                    if (quitEvent != null) quitEvent.Dispose();
                    if (elevatedMarker != null)
                    {
                        try { elevatedMarker.ReleaseMutex(); } catch { }
                        elevatedMarker.Dispose();
                    }
                }
            }
            finally
            {
                if (instanceMutex != null)
                {
                    if (ownsMutex)
                    {
                        try { instanceMutex.ReleaseMutex(); } catch { }
                    }
                    instanceMutex.Dispose();
                }
            }
        }

        private static bool IsCurrentProcessElevated()
        {
            try
            {
                using (var identity = WindowsIdentity.GetCurrent())
                {
                    var principal = new WindowsPrincipal(identity);
                    return principal.IsInRole(WindowsBuiltInRole.Administrator);
                }
            }
            catch
            {
                return false;
            }
        }

        private static Mutex CreateOrOpenMutex(string name, bool initiallyOwned, out bool createdNew, out bool accessDenied)
        {
            accessDenied = false;
            try
            {
                var security = new MutexSecurity();
                using (var identity = WindowsIdentity.GetCurrent())
                {
                    if (identity.User != null)
                    {
                        security.AddAccessRule(new MutexAccessRule(
                            identity.User,
                            MutexRights.FullControl,
                            AccessControlType.Allow));
                    }
                }
                return new Mutex(initiallyOwned, name, out createdNew, security);
            }
            catch (UnauthorizedAccessException)
            {
                createdNew = false;
                accessDenied = true;
                return null;
            }
        }

        private static bool IsNamedMutexPresent(string name)
        {
            try
            {
                Mutex existing;
                if (Mutex.TryOpenExisting(name, out existing))
                {
                    existing.Dispose();
                    return true;
                }
                return false;
            }
            catch (UnauthorizedAccessException)
            {
                return true;
            }
            catch
            {
                return false;
            }
        }

        private static EventWaitHandle CreateCurrentUserQuitEvent()
        {
            try
            {
                var security = new EventWaitHandleSecurity();
                using (var identity = WindowsIdentity.GetCurrent())
                {
                    if (identity.User != null)
                    {
                        security.AddAccessRule(new EventWaitHandleAccessRule(
                            identity.User,
                            EventWaitHandleRights.FullControl,
                            AccessControlType.Allow));
                    }
                }
                bool created;
                return new EventWaitHandle(false, EventResetMode.AutoReset, QuitEventName, out created, security);
            }
            catch
            {
                return null;
            }
        }

        private static bool SignalExistingInstanceToQuit()
        {
            try
            {
                using (var ev = EventWaitHandle.OpenExisting(QuitEventName))
                {
                    return ev.Set();
                }
            }
            catch
            {
                return false;
            }
        }
    }
}
