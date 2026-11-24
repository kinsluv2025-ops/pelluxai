- Chat-specific neutral surface tokens are scoped to `.pellux-chat`, so uploaded chat styling cannot alter other workspace pages.
- Scroll incoming chat text only inside the message pane, so the workspace header and composer remain in place.
- Chat media messages retain generation references, not expiring video URLs; owner-scoped status reads restore progress and playback on reopen.
- Use AI Elements Tool for new media execution cards; preserve the existing incremental SSE transcript and private-image/chart renderer during media additions.

- Chat videos pass an explicit model to the shared charged video job function; transient status-read failures keep polling without resubmitting generation, and completed saved media is not overwritten by later provider polls.