# Escalate stubborn security fixes to the Lovable AI key

## What you will see
- Each security issue (and each error) in the project counts its "Try to fix" attempts.
- If the same issue is still there after 3 tries, its card shows a note "Still not fixed after 3 tries" and a new button: **Fix with Lovable AI**.
- That button sends the fix to the Lovable AI key you saved in Admin, using its strongest model, and reads every file linked to the problem.
- A small switch in Admin → Project AI Agent: "Use Lovable AI key after 3 failed fixes" (on by default), so you can turn it off.
- If no Lovable key is saved, the button says so and points to Admin instead of failing silently.

## How it works
1. Count tries: remember, per project and per issue (file + line + rule), how many fixes were attempted. Reset when the issue disappears from the next security check.
2. After a fix, re-run the security check automatically; if the issue is still there, add 1 to its count.
3. At 3, show the escalation button. Escalated fixes cost normal build credits (not the free daily allowance), and are refunded if nothing changes.
4. On the server, an escalated request skips the usual provider order and goes to the Lovable AI key first (deep model), then falls back to the normal order if that key fails.

## Technical details
- `src/components/project-security-button.tsx` and `preview-errors-panel.tsx`: attempt counter in project-scoped storage keyed by finding signature; render escalation button at >= 3.
- `src/lib/app.functions.ts` `proposeProjectChanges`: new optional `escalate: true` input; when set, force `lovable` provider (admin `provider_credentials` kind `lovable`, then `LOVABLE_API_KEY`) with `google/gemini-3.1-pro-preview`, bypass `claim_free_fix`, charge `sandbox` credits, refund on failure.
- `src/lib/free-fix.ts`: `escalatedFixPrompt()` that includes previous failed attempts' summaries.
- Admin builder controls: add `escalate_to_lovable_after_failures` flag, checked server-side before escalating.
- Test: escalation threshold is 3 and escalated requests never use the free allowance.
