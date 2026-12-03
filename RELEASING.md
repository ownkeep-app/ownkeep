# Releasing OwnKeep

People download OwnKeep to hold their passwords. They read the release page more carefully than they
read almost anything else, and they have no way to check the binary except what we give them. A
release note that says only "Features delivered: …" fails that reader.

Full signing and notarization mechanics live in [`code-signing.md`](code-signing.md). This page is
the release checklist and the note format. To run the whole process with an AI tool, open the parent
`ownkeep-app/` folder and invoke `/release-app`, then `/release-web` for the website (`$release-app` and
`$release-web` in Codex). Those skills and the release scripts live in that folder, outside this repo.

## Checklist

**Before building**

- [ ] `pnpm check` green
- [ ] `pnpm coverage:all` green (>95% both surfaces)
- [ ] `cd src-tauri && cargo test` green
- [ ] `package.json` version is the version being shipped; `node scripts/sync-version.mjs` has run
- [ ] Migration guide covers every data-shape change since the previous `v*` tag
- [ ] `spec.md` / `plan.md` reflect what actually shipped

**Build**

- [ ] Both targets installed: `rustup target add aarch64-apple-darwin x86_64-apple-darwin`
- [ ] Signing and notarization credentials exported (see [`code-signing.md`](code-signing.md) §4)
- [ ] Build Universal 2 explicitly — a bare `pnpm build` is host-arch only and cannot pass the next
      check:

      ```bash
      pnpm tauri build --target universal-apple-darwin --bundles app,dmg --verbose
      ```

      Artifacts land under `src-tauri/target/universal-apple-darwin/release/bundle/`, not
      `target/release/bundle/`.

- [ ] Universal 2, not single-arch: `lipo -archs "…/OwnKeep.app/Contents/MacOS/OwnKeep"` → `x86_64 arm64`
- [ ] `LSMinimumSystemVersion` is `13.0`, matching the documented floor: `/usr/libexec/PlistBuddy -c "Print :LSMinimumSystemVersion" "…/OwnKeep.app/Contents/Info.plist"`

**Verify before uploading** — never ship an artifact you haven't run these against:

```bash
DMG=src-tauri/target/universal-apple-darwin/release/bundle/dmg/OwnKeep_<version>_universal.dmg

codesign -dvvv "$DMG" 2>&1 | grep -E 'Authority|TeamIdentifier'
spctl -a -vvv -t open --context context:primary-signature "$DMG"
xcrun stapler validate "$DMG"
shasum -a 256 "$DMG"
```

- [ ] Authority is `Developer ID Application: Shaojiang Cai (7Y7D9729RJ)`
- [ ] `spctl` → `accepted`, `source=Notarized Developer ID`
- [ ] `stapler validate` → "The validate action worked!"
- [ ] The `.app` inside carries `Contents/embedded.provisionprofile` (required for Touch ID)
- [ ] Record the SHA-256 for the release note

> ⚠️ The stale bundle in `src-tauri/target/release/` from an earlier `pnpm build` may be ad-hoc
> signed and unnotarized. Always verify the exact file you are about to upload — an ad-hoc build
> reports `TeamIdentifier=not set` and `spctl` rejects it.

**Publish**

- [ ] Tag `v<main>.<minor>`, upload the Universal DMG, paste the release note below
- [ ] Immediately bump `package.json` to the next working version and run `node scripts/sync-version.mjs`
- [ ] Smoke-test on a clean Mac: download from the release page, open, verify Gatekeeper does not warn, complete first run

## Release note template

```markdown
## OwnKeep <version>

<One or two sentences: what changed and who should care.>

### Requirements
- macOS 13 or later
- Universal 2 — Apple Silicon and Intel

### Install
Download the `.dmg`, open it, drag OwnKeep to Applications. On first launch macOS asks for
**Accessibility** permission so the `⌘⇧Space` global hotkey works system-wide; OwnKeep runs in the
menu bar with no Dock icon.

Upgrading from an earlier version? Drag the new app over the old one. Your vault lives outside the
app bundle and is untouched. If the data shape changed, OwnKeep shows a migration guide and writes a
pre-migration backup before anything else happens.

### Verify this download
Signed with a Developer ID certificate, built with hardened runtime, notarized and stapled by Apple.
Check it yourself rather than taking my word for it:

    spctl -a -vvv -t open --context context:primary-signature OwnKeep_<version>_universal.dmg
    # expect: accepted / source=Notarized Developer ID

    shasum -a 256 OwnKeep_<version>_universal.dmg
    # expect: <sha256>

### Changes
- …

### Known issues
- …

**Full changelog:** https://github.com/ownkeep-app/ownkeep/compare/v<prev>...v<version>
```

## Ready to paste — v1.9

```markdown
## OwnKeep v1.9

Folders in Files, bar charts and monthly totals in Event Tracker's trends, many more tag icons, and a purchase channel for insurance policies.

### Requirements
- macOS 13 or later
- Universal 2 — Apple Silicon and Intel

### Install
Download the `.dmg`, open it, drag OwnKeep to Applications. On first launch macOS asks for
**Accessibility** permission so the `⌘⇧Space` global hotkey works system-wide; OwnKeep runs in the
menu bar with no Dock icon.

Upgrading from v1.8? Drag the new app over the old one. Your vault lives outside the app bundle and
is untouched. No schema change, no migration, no Emergency Kit re-issue. Backups keep the same
`.okbak` format. No new permissions and no content-security-policy change. Every existing file starts
outside any folder, and every existing policy starts with no purchase channel.

**Before you upgrade, know that:**
- **Back up with v1.8 first if you might go back.** Once v1.9 saves your vault, older versions refuse to open it, including a vault restored from a v1.9 backup.
- **Event Tracker trends open differently.** They now start on the current month as a bar chart, and the **Change** figure is replaced by **Total**, the sum of the values in the range. Switch to a line or pick another range above the chart.

### Verify this download
Signed with a Developer ID certificate, built with hardened runtime, notarized and stapled by Apple.
Check it yourself rather than taking my word for it:

    spctl -a -vvv -t open --context context:primary-signature OwnKeep_1.9.0_universal.dmg
    # expect: accepted / source=Notarized Developer ID

    shasum -a 256 OwnKeep_1.9.0_universal.dmg
    # <sha256>

### Changes
- **Folders in Files.** Put a file in a folder from its edit form (existing folders are suggested; type a new name to make one), or drag it onto a folder tile. Folders appear as tiles before the files at the top level, showing a preview, the file count and the size. Open one to see its files, with an **All files / <folder>** path back; **Add files** inside a folder adds straight into it. Folders don't nest, and a folder disappears once its last file leaves. Filters and search match folder names too, and a command-bar hit opens the file's folder.
- **Trends as bars or a line.** A Line / Bar toggle sits above the chart; the line now shades the area under it.
- **Pick a month.** A month selector beside the year narrows the trend to one calendar month. The view opens on the current month.
- **Total instead of Change.** The trend stats show Time Spanning, Total, Min and Max for the range.
- **More tag icons.** The tag icon picker grows from 24 to 133 icons, grouped by theme (health, mood, money, time, food and drink, sport, travel, home, work and study, media, weather and nature, people and pets) in a scrolling grid. Every icon your tags already use is kept.
- **Purchase channel for insurance policies (购买处).** An optional field on each policy, chosen from a list you edit in Insurance settings (default 支付宝 / 微信 / 银行 / 代理人). It shows in the policy's details, is searchable from the command bar, and is read by Import JSON as `channel`.

### Known issues
- Dragging a file into a folder works only on the first page of the top level, where the folder tiles are. Elsewhere, and to take a file out of a folder, use the file's edit form.
- The premium reminder's 7-day lead can't be changed yet.
- Premium notifications show the plan name, amount, insured person and insurer. macOS may show them on the lock screen, depending on your notification settings.
- Insurance has no JSON export; backups carry its data.
- Insurance e-contracts and attachments, like Event Tracker photos and PDFs, live inside `vault.dat`, so many of them slow every save.
- The backup reminder counts new and edited items, not deletions or renamed stored files. A restore that needs a migration doesn't record a backup date until you take your next backup.
- The number of stored files and their approximate sizes are visible to anyone with access to your disk; names, types, folders and contents are not. Deleting a file removes its ciphertext but doesn't wipe the disk.
- Automatic pre-restore and pre-migration snapshots keep files you've since deleted, using disk space until you remove those snapshots by hand.
- Images and PDFs over 512 MiB can be stored and saved, but not previewed.
- Dragging works within a page or section, not across them, and a sorted list can't yet go back to automatic order.
- Some technical error messages are still in English.
- No sync, no browser autofill, no TOTP generation — all deliberate non-goals.
- macOS only.

**Full changelog:** https://github.com/ownkeep-app/ownkeep/compare/v1.8...v1.9
```

## Ready to paste — v1.8

```markdown
## OwnKeep v1.8

A new Insurance module: every policy in the family in one place, with what you've paid, what's still to pay, when it pays you back, and a reminder before each premium.

### Requirements
- macOS 13 or later
- Universal 2 — Apple Silicon and Intel

### Install
Download the `.dmg`, open it, drag OwnKeep to Applications. On first launch macOS asks for
**Accessibility** permission so the `⌘⇧Space` global hotkey works system-wide; OwnKeep runs in the
menu bar with no Dock icon.

Upgrading from v1.7? Drag the new app over the old one. Your vault lives outside the app bundle and
is untouched. No schema change, no migration, no Emergency Kit re-issue. Backups keep the same
`.okbak` format. No new permissions and no content-security-policy change.

**Before you upgrade, know that:**
- **Back up with v1.7 first if you might go back.** Once v1.8 saves your vault, older versions refuse to open it, including a vault restored from a v1.8 backup.
- **Insurance shows up in the sidebar, switched on.** It starts empty. If you don't want it, turn it off in Settings (**Enable Insurance**); its data is kept either way.

### Verify this download
Signed with a Developer ID certificate, built with hardened runtime, notarized and stapled by Apple.
Check it yourself rather than taking my word for it:

    spctl -a -vvv -t open --context context:primary-signature OwnKeep_1.8.0_universal.dmg
    # expect: accepted / source=Notarized Developer ID

    shasum -a 256 OwnKeep_1.8.0_universal.dmg
    # <sha256>

### Changes
- **Insurance module.** Each policy holds the plan, policy number, insurer, type, a kind (理财 / 消费 / 社保 by default), policyholder, insured and beneficiary, premium and currency, how often and for how many years you pay, the first payment, the card it's paid from, sum insured, cover and how long it lasts, guaranteed and expected rates, the current surrender value, cash values at each stage, claims and notes.
- **Paid count, next premium and totals are worked out from the schedule**, so a premium counts as paid once its day has passed without you touching anything. A policy that has been claimed or surrendered, or whose cover has run out, is greyed out and sorted last; a stop date (premium waiver, claim) ends its premiums early.
- **Ages or dates.** Cover end, payout starts and cash-value stages can be a date or an age of the insured ("at 60"). Set each person's birthday once in **Insurance settings** and every age becomes a date.
- **Payouts** such as "from 2040, 2,000 a month" or "at 60, 50,000 once".
- **Policies table** with filters for insurer, kind, insured, status, type and text. Each insurer keeps one colour. A timeline column shows paid premiums, premiums still to pay, how long cover lasts, the next premium and the first payout. The premium column has a thin bar showing how much of the schedule is paid.
- **Next 12 months** lists the premiums due and the payouts due, soonest first. **Statistics** shows paid, still to pay, due in the next year, paid by year, by insurer, by insured person and by policy. Totals convert through the Finance FX table; a currency without a rate is left out and named.
- **E-contract and attachments.** Attach the policy's e-contract as a PDF (up to 10 MB) or photo, or as a link, which opens in your browser. Add any number of other photos or PDFs, such as a chat with the insurer or a benefit illustration. Files are stored encrypted in the vault and open in the same viewer as Event Tracker attachments.
- **Insurer and kind lists** are edited one per line in Insurance settings.
- **Import JSON** brings existing records in, with a preview of new and updated policies before anything is saved. Importing the same file again updates policies in place, and keeps contracts and attachments added in the app.
- **Premium reminders.** A notification 7 days before each premium of a policy that's still paying and in cover. Clicking it opens the policy.
- Command-bar search for policies is off by default; turn it on in Settings, then use the `i ` scope.

### Known issues
- The premium reminder's 7-day lead can't be changed yet.
- Premium notifications show the plan name, amount, insured person and insurer. macOS may show them on the lock screen, depending on your notification settings.
- Insurance has no JSON export; backups carry its data.
- Insurance e-contracts and attachments, like Event Tracker photos and PDFs, live inside `vault.dat`, so many of them slow every save.
- The backup reminder counts new and edited items, not deletions or renamed stored files. A restore that needs a migration doesn't record a backup date until you take your next backup.
- The number of stored files and their approximate sizes are visible to anyone with access to your disk; names, types and contents are not. Deleting a file removes its ciphertext but doesn't wipe the disk.
- Automatic pre-restore and pre-migration snapshots keep files you've since deleted, using disk space until you remove those snapshots by hand.
- Images and PDFs over 512 MiB can be stored and saved, but not previewed.
- Dragging works within a page or section, not across them, and a sorted list can't yet go back to automatic order.
- Some technical error messages are still in English.
- No sync, no browser autofill, no TOTP generation — all deliberate non-goals.
- macOS only.

**Full changelog:** https://github.com/ownkeep-app/ownkeep/compare/v1.7...v1.8
```

## Ready to paste — v1.7

```markdown
## OwnKeep v1.7

Restore a backup straight from the first screen on a new Mac, and a quiet reminder when your backups fall behind.

### Requirements
- macOS 13 or later
- Universal 2 — Apple Silicon and Intel

### Install
Download the `.dmg`, open it, drag OwnKeep to Applications. On first launch macOS asks for
**Accessibility** permission so the `⌘⇧Space` global hotkey works system-wide; OwnKeep runs in the
menu bar with no Dock icon.

Upgrading from v1.6? Drag the new app over the old one. Your vault lives outside the app bundle and
is untouched. No schema change, no migration, no Emergency Kit re-issue. Backups keep the same
`.okbak` format.

**Before you upgrade, know that:**
- **Back up with v1.6 first if you might go back.** Once v1.7 saves your vault, older versions refuse to open it, including a vault restored from a v1.7 backup.
- **Expect a backup reminder right after upgrading.** v1.6 didn't record when you backed up, so v1.7 treats an existing vault as never backed up until you take one backup. Turn the reminder off in Settings → System if you'd rather not see it.

### Verify this download
Signed with a Developer ID certificate, built with hardened runtime, notarized and stapled by Apple.
Check it yourself rather than taking my word for it:

    spctl -a -vvv -t open --context context:primary-signature OwnKeep_1.7.0_universal.dmg
    # expect: accepted / source=Notarized Developer ID

    shasum -a 256 OwnKeep_1.7.0_universal.dmg
    # <sha256>

### Changes
- **Restore from the first screen.** On a Mac with no vault, choose **Already have a backup? Restore it**, enter the master password or recovery code the backup was made with, then pick the `.okbak` file. There's no need to create a throwaway vault first. The restored vault keeps its own password and recovery code. Touch ID isn't in backups, so turn it on again in Settings afterwards.
- **Backup reminder.** A banner above the Dashboard offers **Back up now** or **Later** (hides it for 7 days). It appears when a vault that's more than a day old has content and has never been backed up, when your last backup is older than the interval you set and something has changed since, or straight away once you add a file or change 10 items. Choose the interval in Settings → System: 7, 14, 30 (the default) or 90 days, or Off. Settings also shows the date of your last backup. Backups are still made only when you choose to make one, and nothing is uploaded.
- **File tiles no longer cover menus.** A PDF tile now draws its first page as an image instead of loading the PDF reader, whose zoom and save controls floated above menus and dialogs. A damaged PDF shows the file icon.
- **Row menus open upward** when there isn't room below them.
- The About panel and the Settings hint about the vault file now describe what's actually there: the vault file plus a folder of stored files, which only a backup copies together.

### Known issues
- The reminder counts new and edited items, not deletions or renamed stored files. A restore that needs a migration doesn't record a backup date until you take your next backup.
- The number of stored files and their approximate sizes are visible to anyone with access to your disk; names, types and contents are not. Deleting a file removes its ciphertext but doesn't wipe the disk.
- Automatic pre-restore and pre-migration snapshots keep files you've since deleted, using disk space until you remove those snapshots by hand.
- Images and PDFs over 512 MiB can be stored and saved, but not previewed.
- Dragging works within a page or section, not across them, and a sorted list can't yet go back to automatic order.
- Event Tracker photos and PDFs still live inside `vault.dat`, so many of them still slow every save.
- Some technical error messages are still in English.
- No sync, no browser autofill, no TOTP generation — all deliberate non-goals.
- macOS only.

**Full changelog:** https://github.com/ownkeep-app/ownkeep/compare/v1.6...v1.7
```

## Ready to paste — v1.6

```markdown
## OwnKeep v1.6

A new Files module for storing files of any type and size, encrypted, with built-in previews. Read the upgrade notes below: backups have a new format, and for the first time your data is more than one file.

### Requirements
- macOS 13 or later
- Universal 2 — Apple Silicon and Intel

### Install
Download the `.dmg`, open it, drag OwnKeep to Applications. On first launch macOS asks for
**Accessibility** permission so the `⌘⇧Space` global hotkey works system-wide; OwnKeep runs in the
menu bar with no Dock icon.

Upgrading from v1.5? Drag the new app over the old one. Your vault lives outside the app bundle and
is untouched. No schema change, no migration, no Emergency Kit re-issue.

**Before you upgrade, know that:**
- **Back up with v1.5 first if you might go back.** Once v1.6 saves your vault, older versions refuse to open it.
- **Backups are now a single `.okbak` file** holding your vault and all stored files. Versions before v1.6 can't restore one. Your existing `.dat` backups still restore in v1.6, but restoring one leaves Files empty.

### Verify this download
Signed with a Developer ID certificate, built with hardened runtime, notarized and stapled by Apple.
Check it yourself rather than taking my word for it:

    spctl -a -vvv -t open --context context:primary-signature OwnKeep_1.6.0_universal.dmg
    # expect: accepted / source=Notarized Developer ID

    shasum -a 256 OwnKeep_1.6.0_universal.dmg
    # <sha256>

### Changes
- **Files module.** Store any file with a title, description, date and category. PDFs, images (zoom and pan), audio and video preview inside the app, and video seeks without loading the whole file. Set a maximum file size in Settings; the default is no limit. Mark an expired file **Invalid** to keep it as a record: it moves to a collapsed section with a dimmed, stamped preview.
- **Your data is no longer one file — a deliberate change.** Everything else stays in `vault.dat`, but file contents are encrypted blobs in a `vault.files` folder beside it: XChaCha20-Poly1305 in 1 MiB chunks, under a key derived from your vault key, so changing your password re-encrypts nothing. Keeping them out of `vault.dat` means large files don't slow every save. Previews are served through a local `ownkeep-file://` scheme that refuses requests while the vault is locked and only serves displayable types; the content security policy allows that scheme for images, media and frames.
- **Faster, fuller backups.** A backup copies already-encrypted files straight through, with progress and Cancel. Restore checks your password first, then authenticates every chunk before anything live changes, so a damaged backup can't replace your vault.
- **Change your master password** in Settings → System → Security. It asks for your current password. Your recovery code and Touch ID keep working; **backups you already made still open with the password they were made with.**
- **Drag to sort** Files, Event Tracker, Notes and Commands, or use the arrow keys on the handle. A list keeps its automatic order until your first drag, then remembers yours.
- **Notes and Commands are now flat lists** with coloured category badges, no longer grouped by category or tag. Command tags show as chips under each title.
- **Jump to any month and year** in every date picker, from 1900 to 30 years ahead.
- **Pagination** for Files and Passwords.

### Known issues
- The number of stored files and their approximate sizes are visible to anyone with access to your disk; names, types and contents are not. Deleting a file removes its ciphertext but doesn't wipe the disk.
- Automatic pre-restore and pre-migration snapshots keep files you've since deleted, using disk space until you remove those snapshots by hand. The app doesn't show this usage yet.
- Images and PDFs over 512 MiB can be stored and saved, but not previewed. Audio and video have no such limit.
- Dragging works within a page or section, not across them, and a sorted list can't yet go back to automatic order.
- Event Tracker photos and PDFs still live inside `vault.dat`, so many of them still slow every save.
- Some technical error messages are still in English.
- No sync, no browser autofill, no TOTP generation — all deliberate non-goals.
- macOS only.

**Full changelog:** https://github.com/ownkeep-app/ownkeep/compare/v1.5...v1.6
```

## Ready to paste — v1.5

```markdown
## OwnKeep v1.5

A new Event Tracker module for things you follow day by day, and the whole app in English or Simplified Chinese.

### Requirements
- macOS 13 or later
- Universal 2 — Apple Silicon and Intel

### Install
Download the `.dmg`, open it, drag OwnKeep to Applications. On first launch macOS asks for
**Accessibility** permission so the `⌘⇧Space` global hotkey works system-wide; OwnKeep runs in the
menu bar with no Dock icon.

Upgrading from v1.4? Drag the new app over the old one. Your vault lives outside the app bundle and
is untouched. No schema change, no migration, no Emergency Kit re-issue — v1.4 and v1.5 open each
other's vaults.

### Verify this download
Signed with a Developer ID certificate, built with hardened runtime, notarized and stapled by Apple.
Check it yourself rather than taking my word for it:

    spctl -a -vvv -t open --context context:primary-signature OwnKeep_1.5.0_universal.dmg
    # expect: accepted / source=Notarized Developer ID

    shasum -a 256 OwnKeep_1.5.0_universal.dmg
    # <sha256>

### Changes
- **Event Tracker module (`⌥⇧7`).** Track something over time — a child's height, sleep, a treatment — as an event with its own quick-entry tags (number with a unit, yes/no, or text, each with an icon; star a tag to highlight it). Fill in a day from a Monday-first calendar with year and month pickers, add free-form items, a note, and photos or PDFs, and mark milestone days. A pannable, zoomable timeline filters to one tag or item; a trending view charts any number tag over a date range with change / min / max. Days can be imported from a CSV, with a preview before anything is saved. Event Tracker is not in the command bar by default; scope a query with the `e` prefix.
- **Photos and PDFs live inside the encrypted vault**, so they are encrypted at rest and travel with every backup and restore — no separate files. Photos are downscaled to 2000 px and re-encoded as JPEG; PDFs are kept as uploaded, up to 10 MB each. To display them, the app's content security policy now allows `data:` images and `blob:` frames (the PDF reader). Scripts are still restricted to the app itself.
- **English and 简体中文.** Settings → System → Appearance → Language: Follow macOS (the default), English, or 简体中文. The switch applies immediately to the command bar, the Dashboard, the menu-bar menu, dialogs and reminder notifications. Translations ship inside the app; nothing is downloaded or machine-translated.
- **Faster saves.** The Dashboard shows a change immediately while the vault is re-encrypted in the background; if the write fails, it reloads what is actually on disk and tells you.

### Known issues
- Your vault is one encrypted file that is rewritten in full on every save, so many large photos make every save in every module slower.
- Some technical error messages (a failed restore or disk error) are still in English, and the default category, tag and finance option lists stay as they were — they are your data, edit them in Settings.
- No sync, no browser autofill, no TOTP generation — all deliberate non-goals.
- macOS only.

**Full changelog:** https://github.com/ownkeep-app/ownkeep/compare/v1.4...v1.5
```

## Ready to paste — v1.4

```markdown
## OwnKeep v1.4

A refreshed app icon and tray icon — same vault, same hotkey, new face.

### Requirements
- macOS 13 or later
- Universal 2 — Apple Silicon and Intel

### Install
Download the `.dmg`, open it, drag OwnKeep to Applications. On first launch macOS asks for
**Accessibility** permission so the `⌘⇧Space` global hotkey works system-wide; OwnKeep runs in the
menu bar with no Dock icon.

Upgrading from v1.3? Drag the new app over the old one. Your vault lives outside the app bundle and
is untouched. No schema change, no migration, no Emergency Kit re-issue.

### Verify this download
Signed with a Developer ID certificate, built with hardened runtime, notarized and stapled by Apple.
Check it yourself rather than taking my word for it:

    spctl -a -vvv -t open --context context:primary-signature OwnKeep_1.4.0_universal.dmg
    # expect: accepted / source=Notarized Developer ID

    shasum -a 256 OwnKeep_1.4.0_universal.dmg
    # <sha256>

### Changes
- **New app icon** across the Dock, Finder, About dialog, and the release DMG.
- **Updated menu-bar tray icon** for light and dark appearance.
- README hero now shows a silent hotkey recording (AVIF with GIF fallback) instead of a still.

### Known issues
- No sync, no browser autofill, no TOTP generation — all deliberate non-goals.
- macOS only.
- OwnKeep has not had a third-party security audit. See [SECURITY.md](https://github.com/ownkeep-app/ownkeep/blob/main/SECURITY.md).

**Full changelog:** https://github.com/ownkeep-app/ownkeep/compare/v1.3...v1.4
```

## Previously shipped — v1.3

```markdown
## OwnKeep v1.3

A notes module with a Markdown editor, and auto-renewing subscriptions that roll themselves forward.

### Requirements
- macOS 13 or later
- Universal 2 — Apple Silicon and Intel

### Install
Download the `.dmg`, open it, drag OwnKeep to Applications. On first launch macOS asks for
**Accessibility** permission so the `⌘⇧Space` global hotkey works system-wide; OwnKeep runs in the
menu bar with no Dock icon.

Upgrading from v1.2? Drag the new app over the old one. Your vault lives outside the app bundle and
is untouched. The vault schema is unchanged at version 11 — v1.3 adds an empty `notes` slice the
first time it opens your vault, and nothing else about the file changes. No migration runs and no
re-issue of the Emergency Kit is needed.

**One thing will surprise your fingers:** Notes takes `⌥⇧4`, so Subscriptions moves to `⌥⇧5` and
Finance to `⌥⇧6`. Modules are numbered by their position in the sidebar, so inserting one shifts
everything below it.

### Verify this download
Signed with a Developer ID certificate, built with hardened runtime, notarized and stapled by Apple.
Check it yourself rather than taking my word for it:

    spctl -a -vvv -t open --context context:primary-signature OwnKeep_1.3.0_universal.dmg
    # expect: accepted / source=Notarized Developer ID

    shasum -a 256 OwnKeep_1.3.0_universal.dmg

### Changes
- **Notes module (`⌥⇧4`).** Markdown notes with a formatting toolbar, a Write/Preview toggle, and a full-screen editing mode. Notes group by category and sort by last edited. Code blocks get the same per-line copy affordance as the Commands module. Rendered Markdown is sanitised before display, so a note pasted in from elsewhere cannot inject markup.
- Notes are **not** in the command bar by default — they are long-form text and would drown out logins and commands. Turn on searchability per module in Settings, or scope a command-bar query to notes with the `n` prefix.
- Subscriptions and Finance move to `⌥⇧5` and `⌥⇧6` to make room for Notes at `⌥⇧4`.
- **Auto-renew subscriptions now roll forward on their own.** When the invoice day arrives, OwnKeep advances the subscription to its next invoice date and notifies you once that it renewed. This is the first feature that writes to your vault without you asking: it happens only while the vault is unlocked, only to the `nextDueDate` of subscriptions you marked auto-renew, and the Dashboard refreshes itself when it does. Manual subscriptions are untouched and still go overdue if you ignore them.
- Reminders are now deduplicated per due occurrence instead of on a five-minute cooldown, so rescheduling an item lets it notify again and nothing fires twice for the same due date.
- Settings keeps its header in place and scrolls the body; theme is a button group rather than a dropdown.

### Known issues
- Notes have no revision history — an edit replaces the previous body. Your backups are the undo.
- The command bar indexes a note's full body when searchability is enabled, so a large note makes for noisy results.
- Your vault is one encrypted file that is rewritten in full on every save, so notes are best kept to notes. A few hundred of them is nothing; pasting entire documents in will make every save in every module slower.
- No sync, no browser autofill, no TOTP generation — all deliberate non-goals.
- macOS only.

**Full changelog:** https://github.com/ownkeep-app/ownkeep/compare/v1.2...v1.3
```

## Previously shipped — v1.2

Kept for reference. Every value below was verified against the published artifact on 2026-08-22;
the tag `v1.2` points at the Touch ID merge and is not re-cut.

```markdown
## OwnKeep v1.2

Touch ID unlock, a signed and notarized build, and the OwnKeep identity across the app.

### Requirements
- macOS 13 or later
- Universal 2 — Apple Silicon and Intel

### Install
Download the `.dmg`, open it, drag OwnKeep to Applications. On first launch macOS asks for
**Accessibility** permission so the `⌘⇧Space` global hotkey works system-wide; OwnKeep runs in the
menu bar with no Dock icon.

Upgrading? Drag the new app over the old one — your vault lives outside the app bundle and is
untouched. v1.2 writes a forward-incompatible container (v3), so older builds will refuse the file
afterwards; the migration guide runs first and writes a pre-migration backup.

After upgrading, regenerate the Emergency Kit once from Settings to move its recovery wrap to the
current derivation context. Your existing recovery code keeps working until you do.

### Verify this download
Signed with a Developer ID certificate, built with hardened runtime, notarized and stapled by Apple.

    spctl -a -vvv -t open --context context:primary-signature OwnKeep_1.2.0_universal.dmg
    # expect: accepted / source=Notarized Developer ID

    shasum -a 256 OwnKeep_1.2.0_universal.dmg
    # c9155adb8dda341c16852b1efaa56cf549c86ebc69519f877d23b214307f7a2c

### Changes
- **Touch ID unlock (opt-in, off by default).** Enroll from Settings → System → Security while the vault is unlocked. It's a third envelope wrap, never a replacement: the master password and recovery code always unlock, so losing or disabling Touch ID can't lock you out. The biometric key is device-local, excluded from backups, and invalidated if your enrolled fingerprints change.
- **Signed and notarized releases.** Gatekeeper opens OwnKeep cleanly on a new Mac with no warning.
- **OwnKeep identity** across the app, vault location, backup filenames, and docs.
- Dashboard list improvements: sorting, column resize, detail modals, password quick actions.
- Notes fields are multi-line; subscriptions show the next invoice date.

### Known issues
- No sync, no browser autofill, no TOTP generation — all deliberate non-goals.
- macOS only.
```
