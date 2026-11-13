# Fix Myndely's empty Admin page

## What's wrong
During one of today's AI builds (around "Pls I don't see admin panel"), Myndely's Admin page was rewritten. Three placeholder tabs replaced the real tools ("Admin Panel", "User Management", "Settings"), and each tab shows only one line of text. The real admin tools still exist in the project, but nothing shows them anymore: coin store, payouts, verification, users, activity, team messages, gift songs, lucky gifts, Pellux AI, Stripe webhook and TikTok pixel. The live video key form and the Stripe button form are also still in the page's logic, but they aren't shown either.

## What I'll change (Myndely only)
1. Rebuild Myndely's Admin page with clear tabs that show the real tools again:
   - **Keys & servers**: live video (LiveKit URL, key, secret, plus a Test button), Pellux AI key, Stripe buy button, Stripe webhook and TikTok pixel
   - **Store & payments**: coin store editor and payouts
   - **Users**: user list, activity and verification requests
   - **Content**: team messages, gift songs and lucky gifts
2. Remove the three placeholder files (Admin Panel, User Management and Settings) and their imports.
3. Keep Sign out and the "not the admin" message unchanged.
4. Save this as a new Myndely version so you can undo it from History.

## How I'll check it
Open Myndely's preview at /admin on a phone-sized screen, check that each tab shows its real tools, and save a test live video key to confirm "Saved" appears.

## Technical details
- Edit `src/routes/_authenticated/admin.tsx` in the Myndely project files: replace the `chooseComponent`/`adminComponent` logic with a `tab` state, and render the LiveKit and Stripe forms that are already wired, plus the imported admin components.
- Delete `src/components/AdminPanel.tsx`, `UserManagement.tsx` and `Settings.tsx` from Myndely, after confirming nothing else imports them.
- Pellux AI's own code is not touched. The preview adapter already makes these admin actions work with preview storage.
