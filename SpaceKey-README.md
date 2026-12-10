# SpaceKey — How It Works

**SpaceKey** ([SpaceKey.cs](SpaceKey.cs) → `SpaceKey.exe`) is a lightweight, zero-dependency Windows system-tray application written in C# (.NET Framework 4 / WinForms + Win32 P/Invoke) that remaps a configurable key or shortcut (default: **`Right Alt`**) into a system-wide **`Space`** key.

---

## 1. Architecture Overview

```text
Physical Key Event
       │
       ▼
Windows Input Queue ──► WH_KEYBOARD_LL Hook (SpaceKeyApp.HookCallback)
                               │
          ┌────────────────────┼────────────────────┐
          ▼                    ▼                    ▼
  LLKHF_INJECTED set?   Capture Mode?        Normal Mode (_enabled)
   (pass through)      (record shortcut)     ├─ Single key (e.g. Right Alt)
                                             │   └─ Swallow original + SendInput(VK_SPACE)
                                             └─ Combo (e.g. Ctrl + /)
                                                 └─ Release modifiers -> VK_SPACE -> Restore modifiers
```

---

## 2. Startup, Single-Instance Guard & Message Loop

Located in `Program.Main` (`SpaceKey.cs`):

1. **Command-line flags:**
   - `--enable-startup`: Calls `SpaceKeyApp.SetStartupEnabled(true)` to register SpaceKey in Windows Startup (only applied after acquiring the single-instance lock).
   - `--quiet`: Suppresses the startup balloon notification and reminder dialog (used automatically when Windows boots SpaceKey).
2. **Single-instance Mutex & Elevated Handover:**
   - Acquires `Local\SpaceKey_SingleInstance_9B3FA05C` with an explicit current-user `MutexSecurity` ACL so standard and elevated instances can inspect it without `UnauthorizedAccessException`.
   - If a standard instance is running and a new instance is launched **As Administrator**, the elevated instance signals `Local\SpaceKey_QuitEvent_9B3FA05C` so the standard instance exits cleanly and hands over ownership.
   - Otherwise, if another instance is already active and `--quiet` is not set, SpaceKey shows a clear dialog informing the user that it is already running in the system tray.
3. **WinForms Message Loop:**
   - Runs `Application.Run(new SpaceKeyApp(!quiet, quitEvent))` via `ApplicationContext` (no main window—only a system tray icon).
   - A standard Windows message pump is required on the hook thread so `WH_KEYBOARD_LL` callbacks are dispatched immediately without timing out. The startup reminder dialog is deferred via a 50ms `Timer` so `Application.Run` is already active and exiting while the dialog is open never leaves a zombie process.

---

## 3. System-Wide Keyboard Hook (`WH_KEYBOARD_LL`)

Located in `SpaceKeyApp.InstallHook` (`SpaceKey.cs#L326-L346`) and `SpaceKeyApp.HookCallback` (`SpaceKey.cs#L348-L433`):

- **Hook installation:** Calls `SetWindowsHookEx(WH_KEYBOARD_LL, _hookProc, GetModuleHandle(curModule.ModuleName), 0)` (`WH_KEYBOARD_LL = 13`). Passing thread ID `0` installs the hook globally for the current desktop session.
- **Loop prevention:** Each incoming event is marshaled into `KBDLLHOOKSTRUCT`. If `info.flags & LLKHF_INJECTED` (`0x10`) is non-zero, `HookCallback` immediately delegates to `CallNextHookEx` so synthetic keystrokes emitted by `SendInput` (or other automation tools) are never re-intercepted.
- **Event suppression:** Returning `(IntPtr)1` from `HookCallback` consumes the original key event before Windows or the active application processes it (for example, preventing `Right Alt` from focusing the active window's menu bar).

---

## 4. Key Translation Modes (`SendInput`)

Depending on `ShortcutConfig.HasModifiers` (`NeedCtrl || NeedAlt || NeedShift`), `HookCallback` uses one of two strategies:

### A. Single-Key Remap (Default: `Right Alt` / `VK_RMENU`)
Handled at `SpaceKey.cs#L370-L402` and `SendSingleKey` (`SpaceKey.cs#L496-L501`):

- **AltGr handling:** On keyboard layouts where `Right Alt` functions as `AltGr` (such as US-International or European layouts), Windows injects a synthetic `VK_LCONTROL` (`0xA2`) with scan code `0x21D` (`ALTGR_LCTRL_SCANCODE`) alongside `VK_RMENU`. SpaceKey detects this specific scan code and swallows both its keydown and keyup (`_swallowAltGrLCtrlUp`), preventing accidental `Ctrl + Space` triggers while leaving real `Left Ctrl` presses untouched.
- **Press & release forwarding:**
  - `WM_KEYDOWN` / `WM_SYSKEYDOWN` on `TriggerVk` → `SendSingleKey(VK_SPACE, false)` + return `(IntPtr)1`.
  - `WM_KEYUP` / `WM_SYSKEYUP` on `TriggerVk` → `SendSingleKey(VK_SPACE, true)` + return `(IntPtr)1`.
- Because both keydown and keyup are mirrored, **holding down `Right Alt` repeats spaces** naturally at the system's key-repeat rate.
- `CreateKeyInput` (`SpaceKey.cs#L548-L571`) populates `wScan` with `MapVirtualKey((uint)vk, 0)` and sets `KEYEVENTF_EXTENDEDKEY` (`0x0001`) for extended keys (`VK_RMENU`, `VK_RCONTROL`, `VK_INSERT`, `VK_DELETE`, `VK_LWIN`, `VK_RWIN`, `VK_APPS`).

### B. Modifier + Key Combo (e.g., `Ctrl + /`, `Alt + /`, `Shift + Backspace`)
Handled at `SpaceKey.cs#L403-L428` and `SendSpaceForCombo` (`SpaceKey.cs#L503-L546`):

- Checks `GetAsyncKeyState` for `VK_CONTROL`, `VK_MENU` (`Alt`), and `VK_SHIFT` against the configured `NeedCtrl`, `NeedAlt`, and `NeedShift` flags.
- When triggered on keydown, `SendSpaceForCombo` builds a single batched `SendInput` array so the target application receives a clean `Space` rather than `Ctrl+Space` or `Alt+Space`:
  1. **Menu-bar suppression (if `Alt` is held):** Sends an unassigned virtual key (`VK_MASK = 0xE8`) down + up before releasing `Alt`, preventing Windows from interpreting the synthetic `Alt` release as a request to focus the window's menu bar.
  2. **Temporary modifier release:** Sends `KEYEVENTF_KEYUP` for whichever physical modifiers (`VK_LCONTROL`, `VK_RCONTROL`, `VK_LMENU`, `VK_RMENU`, `VK_LSHIFT`, `VK_RSHIFT`) are currently held down.
  3. **Space injection:** Sends `VK_SPACE` down + up.
  4. **Modifier restoration:** Re-presses the previously held modifiers so the user can keep holding `Ctrl`/`Alt`/`Shift` and tap the trigger key multiple times.
  5. **Post-restore `Alt` mask (if `Alt` was restored):** Sends `VK_MASK` (`0xE8`) down + up again so that when the user physically releases `Alt` afterward, the menu bar still does not activate.
- On keyup of `TriggerVk`, `_comboActive` is cleared and the release is swallowed.

---

## 5. System Tray UI & Custom Shortcut Recorder

- **Tray Icons (`CreateTrayIcon`, `SpaceKey.cs#L747-L786`):**
  - Programmatically draws two 32×32 rounded-square icons with a spacebar glyph (`[_]`): blue when active, gray when paused.
  - Double-clicking the tray icon (or clicking **Enabled**) toggles `_enabled`.
- **Context Menu (`SpaceKeyApp` constructor, `SpaceKey.cs#L263-L324`):**
  - **Enabled** toggle (active/paused)
  - **Presets:** `Right Alt`, `CapsLock`, `Right Ctrl`, `Insert`, `Ctrl + /`, `Alt + /`, `Shift + Backspace`
  - **Custom Shortcut...** dialog
  - **Run at Windows Startup** toggle
  - **Exit**
- **Custom Shortcut Recorder (`CaptureForm` + `HandleCaptureKey`, `SpaceKey.cs#L435-L489`, `SpaceKey.cs#L801-L877`):**
  - Sets `_capturing = true` while `CaptureForm` is open so the hook records keystrokes instead of emitting spaces.
  - Uses the low-level hook rather than WinForms `KeyDown` so it can distinguish left vs. right modifiers (`Right Alt` vs. `Left Alt`, `Right Ctrl` vs. `Left Ctrl`).
  - Pressing and releasing a modifier key alone captures that single modifier; pressing a non-modifier key while holding modifiers captures the full combination. Pressing `Esc` cancels capture, and bare `Space` is ignored.

---

## 6. Persistence & Shutdown

- **Shortcut Config (`LoadConfig` / `SaveConfig`, `SpaceKey.cs#L703-L745`):**
  - Stored at `%APPDATA%\SpaceKey\config.txt` in the format `TriggerVk;NeedCtrl;NeedAlt;NeedShift` (e.g., `165;0;0;0` for `Right Alt`).
- **Windows Startup (`IsStartupEnabled` / `SetStartupEnabled`, `SpaceKey.cs#L679-L701`):**
  - Reads/writes `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` under the value name `SpaceKey`, set to `"<path>\SpaceKey.exe" --quiet`.
- **Clean Shutdown (`ExitThreadCore`, `SpaceKey.cs#L659-L677`):**
  - Unhooks `_hookId` via `UnhookWindowsHookEx`, hides and disposes the `NotifyIcon`, and disposes the tray icons.

---

## 7. Build Command & Security Boundary Note

Compile from source with the built-in .NET Framework 4 C# compiler:

```powershell
& "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /optimize+ /out:"SpaceKey.exe" /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll "SpaceKey.cs"
```

> **Reboot / Desktop Session Note:** When launched manually (without `--quiet`), SpaceKey displays a startup reminder dialog. If the shortcut does not take effect immediately (for example, if `Right Alt` still shifts focus to the window menu bar when started from a script or background tool), launch `SpaceKey.exe` directly from File Explorer, or **sign out / reboot Windows** so Windows Startup runs it inside your interactive desktop session.
>
> **Windows UIPI Note:** Windows User Interface Privilege Isolation prevents a standard-privilege process from using `SendInput` to send keystrokes into elevated (Administrator) windows. Run `SpaceKey.exe` as Administrator if you need SpaceKey to work inside elevated terminals or tools.
