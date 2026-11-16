# Code protection setting

Add a **Code protection** section in Project Settings, with one switch per protection. The owner turns them on or off.

## What the owner gets
1. **Hide code from others** – only the owner can see the Code tab, download the ZIP, or push to GitHub. Anyone else with access (team members, people the project was handed to before they own it) sees the preview only.
2. **Block copying the project** – if the project is listed in the Marketplace, visitors can open the live app but there is no way to get or copy its files. A "Code protected" badge appears on the listing.
3. **Make the live site harder to read** – when publishing, scripts are squeezed into unreadable form, original-code maps are left out, and right-click / view-source shortcuts are discouraged.

## Honest limit
A live website always sends some code to the visitor's browser, so no site (Lovable included) can make it 100% uncopyable. These options stop easy copying and keep your original project files private.

## Technical details
- New owner-only table `project_code_protection` (project_id, hide_code, block_copy, obfuscate_publish), service-role writes, RLS + grants.
- Owner-only server functions `getCodeProtection` / `saveCodeProtection`; owner verified via the project row.
- Server checks in file-read, ZIP export and GitHub push functions reject non-owners when `hide_code` is on (enforced on the server, not just hidden buttons).
- Publish step: when `obfuscate_publish` is on, minify inlined JS and strip sourcemap comments in the shared inline-assets helper.
- New `project-code-protection.tsx` section inside `project-settings-dialog.tsx`; badge in `marketplace.tsx`.
- Record the rule in `AGENTS.md`.
