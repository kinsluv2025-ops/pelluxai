# Image Studio upload and editing

## What will change
- Add Create and Edit modes to Image Studio.
- Let signed-in users upload a JPG, PNG, WebP, GIF, MP4, or WebM reference with an immediate preview and remove/replace controls.
- For image uploads, send the original file plus the edit instruction to the image editing endpoint.
- For video uploads, use the supported Gemini image model to inspect the clip and create a polished still image from it.
- Show streamed previews while the image is being made, then display the final result clearly.
- Add practical edit shortcuts such as enhance quality, remove distractions, fix lighting, restore detail, and clean background while keeping the instruction editable.
- Validate file type and size before upload, preserve provider error messages, and keep failed requests on-screen without blanking the page.
- Save completed edits in the existing image gallery with their source type and settings.

## Technical details
- Add an authenticated multipart image-edit API route that forwards the file to Lovable AI Gateway and streams its response.
- Use `openai/gpt-image-2.5-sunburst` for image edits and `google/gemini-3.1-flash-image` for video-to-image edits, matching each model's required request format.
- Add the shared image stream parser and its small parsing dependency.
- Extend the existing generation-saving server function so final streamed results can be recorded under the signed-in user.
- Keep all provider credentials server-side and apply the existing account checks and image rate limits.
- Update Image Studio metadata and verify create/edit flows on desktop and mobile.
