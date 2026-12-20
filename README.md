# Mini Projects (`1149CipherX`)

![Utilities](https://img.shields.io/badge/Collection-Utilities%20%26%20Scripts-8b5cf6)
![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20Browser%20%7C%20Mobile-22d3ee)

Collection of small utilities, browser automation userscripts, system-tray tools, and master prompts built by **Sami** (`1149CipherX`).

> **Related:** [Profile (`1149CipherX`)](https://github.com/1149CipherX) · [NOVA Super-App (`v11.50`)](https://github.com/1149CipherX/NOVA)

## Included Projects & Files

| File / Path | Category | Description |
|---|---|---|
| [`Copter.io-Automation-Suite-Sami.user.js`](Copter.io-Automation-Suite-Sami.user.js) | Userscript | Tampermonkey automation suite for Copter.io (`v01.30.04`) with guarded automation, main toggles, hidden automated sub-controls, and renderer-loss failsafe. |
| [`Copter.io.txt`](Copter.io.txt) | Userscript (`v01.37.01-rc1`) | Hardened Copter.io automation suite (`v01.37.01-rc1`) with starter-specific Evo #2 branch routing, standoff tuning, players-only targeting & panel fade modes. |
| [`slither.io.txt`](slither.io.txt) | Userscript | Slither.io Zoom Slider (`v1.0.0`, page-scope hook) with `auto`, `manual`, and `max` camera zoom modes. |
| [`dist/copter-automation-suite-pc_v1.js`](dist/copter-automation-suite-pc_v1.js) | Userscript (PC) | Copter.io Automation Suite v1.5 (PC / Desktop keyboard & mouse build). |
| [`dist/copter-automation-suite-mobile_v1.js`](dist/copter-automation-suite-mobile_v1.js) | Userscript (Mobile) | Copter.io Automation Suite v1.5 (Mobile / Firefox Android Tampermonkey build). |
| [`SpaceKey.cs`](SpaceKey.cs) · [`SpaceKey-README.md`](SpaceKey-README.md) | Windows Tool (C#) | Lightweight zero-dependency C# Windows system-tray app using `WH_KEYBOARD_LL` + `SendInput` to remap a configurable shortcut (default: `Right Alt`) to `Space`. |
| [`MessageVault/`](MessageVault/) · [`MessageVault .apk`](MessageVault%20.apk) · [`MessageVault-README.md`](MessageVault-README.md) | Android App (Source + APK) | **MessageVault v1.5.0** (`com.messagevault.app`, versionCode `6`) — full Gradle/Java Android project + release APK for encrypted offline notification archiving, deduplication, PBKDF2/biometric lock & CSV export. |
| [`nova_prompt.txt`](nova_prompt.txt) | Prompt Spec | Master development prompt and architecture specification for **NOVA ✦**. |
| [`1.zip`](1.zip) | Prototype Archive | Alternate NOVA Next.js student super-app prototype with multi-route App Router views and Class 12 Wisdom Vault (`wisdom.ts`). |
| [`2.zip`](2.zip) | Prototype Archive | Full NOVA Next.js build featuring `Class12DailyModule`, 17 frosted-glass themes (`NOVA_THEMES`), modular API entity routes, and offline IndexedDB sync. |

## Quick Usage

- **Userscripts (`.user.js` / `dist/`):** Install **Tampermonkey** (Desktop Chrome/Edge/Firefox or Firefox Android), create a new userscript, paste or import the target `.js` file, and enable it.
- **SpaceKey (`SpaceKey.cs`):** Read [SpaceKey-README.md](SpaceKey-README.md) for architecture, single-instance guard, and compiling `SpaceKey.exe` using Windows `.NET Framework 4` `csc.exe`.
- **MessageVault (`MessageVault .apk`):** Sideload on Android 6.0+ (`API 23+`) and grant Notification Access in Android Settings; see [MessageVault-README.md](MessageVault-README.md) for features and privacy details.
