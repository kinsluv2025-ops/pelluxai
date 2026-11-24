# Video flow check

**Rule:** Videos should use the chosen service, keep checking through brief interruptions, and show saved results without starting another paid video.

The user approved extending the repairs to Studio, History, Run, retries and connected tools. Existing provider selection and paid-only video pricing are preserved.

| Place inspected | Result from reading its code |
| --- | --- |
| Chat: Video mode, ordinary creation requests, image animation, reopening conversations | Uses the approved Grok model unless another model is explicitly selected. Saves a generation reference and shows progress/player inline. Temporary status-read errors keep polling; synchronous submission guards prevent duplicate media starts. |
| Chat startup | Now also waits on an explicit pre-charge rate-limit deferral using the same safe continuation as Studio. Does not replay provider/transport failures. |
| Shared video start and status checks | Selected service is resolved before charging; saved keys can start/poll without a gateway-only readiness gate. Completed/failed saved videos are not overwritten by later provider polls. |
| Video Studio: single clips, long-video parts, live refresh, playback and download | Selected saved services are no longer blocked by gateway-only button readiness. Creation and fresh paid retries use the shared start function. Poll intervals cannot overlap; long-video playback requires consecutive completed parts and shows missing-file notices. |
| Manual retry | Explicit retry creates a new charged job, preserves the saved model and any retained source link, and leaves the failed original intact. Uploaded sources must be reattached through remix. |
| Automatic failed/timed-out job recovery | Removed: failed or slow jobs are never automatically resubmitted or charged again. |
| Run page: video from preview | Uses the shared start and safe pre-charge continuation; displays inline progress and result after a successful start. Existing service selection is unchanged. Script-triggered creation now requires confirmation unless responding to the explicit Generate button; duplicate events are ignored while starting. |
| History: Videos tab | Refreshes pending jobs and displays inline players with download and unavailable-file messages. |
| Connected tools: Generate video | Uses the shared paid start, caller-scoped client, suspension check and optional model selection. No gateway-only gate or privileged row insertion. |
| Connected tools: List creations | Performs bounded caller-scoped pending status reads before returning signed saved-video links. |
| Admin/provider readiness | Readiness currently checks environment gateway credentials, not the selected saved-key service. No Admin settings changed. |
| Private playback, seeking, downloads and deletion | Saved-generation signature/existence checks, private source storage and no-cache streaming apply across provider links; existing tests pass. |
| Credit charge/refund functions | Source shows row-locked fractional accounting, paid-only videos and refusal when purchased credits are insufficient. Refund amounts for future failed starts are pinned to the amount actually charged, even when pricing changes in flight. No existing prices, balances, refunds or settled records changed. |
| Private-source database trigger | Source moves new provider output addresses into private storage and keeps generation references public; deferred parent constraint supports insertion and deletion cascades. No migration or existing records changed. |
| Combined creation list | Both typed video lists and mixed lists retain protected video links; shared polling cooldown prevents realtime refresh/write loops. Code reviewed. |
| Image Studio video uploads | Code reviewed: video input produces a still-image edit, not a paid video job; unchanged. |
| Background completion | The existing authenticated per-minute bot scheduler now performs bounded sequential status-only reads. New completions archive bytes in existing private media storage before being marked completed; signed playback still checks saved-row existence. This revision needs republishing. |

**Verification:** 42 regression tests pass. This follow-up reread every listed code path and the deployed spend/grant credit functions and private-source trigger. Signed-in phone and desktop checks confirm enabled Studio controls for saved Grok, History players, clear unavailable-file notices, no horizontal overflow and no page errors. Studio and Run both reject requests before inference when purchased credits are below the 60-credit video price. A signed-in Run check confirmed a declined scripted request made zero start calls and duplicate preview events made exactly one; no page errors. Studio now also shows unavailable-file notices for the two older videos. MCP manifest extraction succeeds. Connected-tool execution, scheduled provider completion and new paid archival were code-reviewed/unit-tested, not exercised live; no services or new schedules were enabled; existing private storage and the existing active scheduler are reused.

**Remaining blockers:** Newly charged generation, private archival and playback could not be exercised end-to-end because purchased credits are insufficient. The two existing completed gateway videos have no retained private source; both fail playback and now show unavailable-file messages. Their old provider files may have expired and were not regenerated. Connected tools and scheduled completion use this revision only after republishing.
