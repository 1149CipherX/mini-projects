# MessageVault — Android notification archive

MessageVault is a phone-first Android app that archives notification posts from installed apps after you explicitly enable its Notification access in Android Settings. It can run in the background through Android's `NotificationListenerService`. Notifications that arrive before access is enabled cannot be recovered. Use **Pause capturing** to stop new saves without revoking access.

## New in version 1.5

- **Floating scroll-to-top arrow**: after you scroll down the archive, a circular button appears in the bottom-right corner (clear of the system navigation bar). Tap it to glide smoothly back to the top.
- **Stay or leave confirmation**: pressing Android Back now opens a confirmation dialog ("Stay or leave?") instead of closing the app immediately. **Stay** keeps you in MessageVault; **Leave** closes it. While selection mode is active, Back exits selection mode first. On the lock screen, Back still leaves normally.
- **Downloads section**: notifications from download managers, files/downloads packages, and any notification whose title or message mentions a transfer speed like **MB/s**, download progress, or "float"/"floating" are grouped into a new **Downloads** section. These entries are removed from Browsers, System and Other apps so the same notification never appears in two sections.
- **Stronger deduplication**: repeated progress updates from the same app and title (for example `Downloading… 4.2 MB/s 35%` followed by `Downloading… 5.8 MB/s 60%`) now collapse into a single card that keeps the newest text, timestamp and star. The deduplication hash ignores changing speeds, sizes, percentages and time-left values, while ordinary notifications keep the strict normalized-content deduplication from 1.4. Existing duplicates are collapsed and backfilled on load (schema v4 migration preserves older entries).

## New in version 1.4

- Identical notifications from the same source app are stored once. Comparison normalizes Unicode, letter case, and whitespace in the title and message; a blank-content notification is exempt. Repeated content remains suppressed even if it appears again later. Existing duplicates are collapsed on load, keeping the newest copy and retaining a star if any collapsed copy was starred.
- **Meetube** is categorized with **YouTube**. New sections include **YouTube Music, Music, Browsers, Games, Social, Productivity**, while keeping **All apps, WhatsApp, System, and Other apps**. Game detection uses Android app categories and name fallbacks for chess, Checkmate, and World Map Quiz; browser and music sections use app labels and package metadata. A section may be empty if no matching app has archived notifications.
- The list initially renders 25 matching cards and provides a **Load 25 more** button. Searching and filtering still cover the newest 5,000 archive entries.
- Enter selection mode to check individual notifications, select the entire archive, and delete the selection in one confirmed action. **Delete all** remains available to clear the full archive directly.
- Optional app lock choices are **biometrics with Android device credentials**, a separate numeric app PIN (6+ digits), or an app password (8+ characters). App credentials are stored as salted PBKDF2 hashes; failed app-credential attempts are rate-limited. The lock is off until enabled. Notification capture continues in the background while the app is locked.

Other features include:

- Search by app, title, or body; filter by source app or starred status.
- Tap an entry to copy its content, star/unstar it, or delete just that item.
- Export the most recent 5,000 archived entries to CSV using Android's file picker. Exported CSV is **unencrypted plaintext** and includes message content; choose a trusted location and protect the file.
- See the last saved time and a non-sensitive capture/storage error message when available.
- Use the supplied transparent notification-vault image for the app header, launcher icon, and listener service identity.
- Preserve existing database entries through SQLite schema migrations when installing an update.

## Privacy and data handling

- Notification title, body, and source package are encrypted with AES-GCM using a key held by Android Keystore. The database also contains timestamps, favorite flags, a non-reversible event identifier, and a non-reversible normalized-content hash used to suppress duplicates.
- There is no Internet permission, upload, analytics, or account connection. Android backup and device-transfer backup are explicitly excluded.
- Notification access is a sensitive Android permission. The app explains why it is needed and sends you to the system-controlled settings screen; only you can grant or revoke it.
- The optional app lock gates access to the app interface and uses Android biometric/device authentication or a local app credential. It does not make Android Keystore's existing database-encryption key biometric-bound; the archived content remains encrypted with AES-GCM at rest.
- Anyone who can unlock this device and open MessageVault may read the archive. Secure your device and use **Delete all** when you no longer want the content.
- Android and each source app control what appears in notifications. Apps that suppress notification previews, notifications disabled by Android, and some system/managed-profile notifications may not provide usable content or may not be exposed to this listener. Do not treat the archive as guaranteed capture of every event on every device.
- Android may restrict or disconnect listeners under battery, profile, or manufacturer policies. Check the access status and last-saved time in the app if capture stops.

## Install

Install `app/build/outputs/apk/debug/app-debug.apk` on Android 6.0 (API 23) or later. Open MessageVault, read the disclosure, tap **Enable in Android settings**, and enable MessageVault in Android's notification-access screen. Permission must be granted manually. Notifications are archived only from then onward.

This update uses version code 6 (version 1.5.0) so Android can recognize it as newer than earlier builds. In-place updating requires the same signing key as the earlier APK; if Android reports a signature conflict, export important data first if available, then uninstall the old app before installing. Uninstalling clears the local archive and its Keystore key.

## Build

Requires JDK 17+ and Android SDK Platform 35 / Build Tools 35.0.0:

```sh
gradle assembleDebug
```

APK output: `app/build/outputs/apk/debug/app-debug.apk`.
