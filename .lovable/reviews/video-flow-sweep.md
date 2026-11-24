# Video flow check

**Rule:** Videos should use the chosen service, keep checking through brief interruptions, and show saved results without starting another paid video.

Your request concerned Chat. Other screens were inspected, but their settings, permissions and saved paid records were not changed.

| Place inspected | Result from reading its code |
| --- | --- |
| Chat: Video mode, ordinary creation requests, image animation, reopening conversations | Uses the approved Grok model unless another model is explicitly selected. Saves a generation reference and shows progress/player inline. Temporary status-read errors keep polling. |
| Chat startup | Now also waits on an explicit pre-charge rate-limit deferral using the same safe continuation as Studio. Does not replay provider/transport failures. |
| Shared video start and status checks | Selected service is resolved before charging; saved keys can start/poll without a gateway-only readiness gate. Completed/failed saved videos are not overwritten by later provider polls. |
| Video Studio: single clips, long-video parts, live refresh, playback and download | Passes its chosen model and continues checking pending jobs after read errors. However, its Create and Retry buttons still depend on gateway-only readiness, potentially blocking saved-key video services. |
| Manual retry | Still has a gateway-only readiness check. It preserves the saved model, but does not preserve the starting image when resubmitting. |
| Automatic failed/timed-out job recovery | Uses the saved model, but can resubmit up to two times and does not preserve the starting image. This is existing behavior, not a newly enabled retry. |
| Run page: video from preview | Starts through the shared video function and directs the user to Studio; it does not show the result inline there. Its service selection remains unchanged. |
| History: Videos tab | Reads saved statuses only; it neither checks pending provider jobs nor offers inline playback. |
| Connected tools: Generate video | Separate implementation still checks gateway-only readiness. Unlike Chat/Studio, it does not call the shared credit charge/refund function. |
| Connected tools: List creations | Signs saved playback links but only reads saved statuses. Alone, it cannot advance a pending provider job to completion. |
| Admin/provider readiness | Readiness currently checks environment gateway credentials, not the selected saved-key service. No Admin settings changed. |
| Private playback, seeking, downloads and deletion | Saved-generation signature/existence checks, private source storage and no-cache streaming apply across provider links; existing tests pass. |
| Credit charge/refund functions | Source shows row-locked fractional accounting, paid-only videos and refusal when purchased credits are insufficient. No prices, balances, refunds or settled records changed. |
| Private-source database trigger | Source moves new provider output addresses into private storage and keeps generation references public; deferred parent constraint supports insertion and deletion cascades. No migration or existing records changed. |
| Background completion | No video poller was found in the shared bot scheduler. Provider jobs run remotely, while Chat/Studio drive completion status reads when open. History/connected-tool-only use can therefore retain stale pending status. |

**Verification:** Signed-in phone test confirmed Grok selection, a clear insufficient-credit response, preserved prompt and saved response after reload, no horizontal overflow and no page errors. Regression tests cover saved references, polling, private playback, long clips and safe rate-limit continuation.

**Still unverified:** A newly charged video completing and playing inside Chat. The account has 52.25 purchased credits; one video requires 60. Earlier standalone Grok provider testing completed, but that does not verify the paid Chat flow.

The remaining Studio, retry, History, Run and connected-tool discrepancies are outside the requested Chat screen; approval is needed before expanding the changes.