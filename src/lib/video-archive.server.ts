import { fetchVideoMedia } from '@/lib/video-delivery.server';
import { MAX_UPLOAD_BYTES, putObject } from '@/lib/project-storage.server';

/** Retain the original result, never render another paid video to recover it. */
export async function archiveVideo(ownerId: string, id: string, jobId: string, url?: string) {
  let response: Response;
  if (url?.startsWith('https://')) {
    response = await fetchVideoMedia(url, new Request(url, { signal: AbortSignal.timeout(30_000) }));
  } else if (/^video_[a-z0-9]+$/i.test(jobId)) {
    const { downloadVideo } = await import('@lovable.dev/ai-gateway');
    response = (await downloadVideo(jobId)).toResponse();
  } else {
    throw new Error('The video service has not supplied the finished file yet.');
  }
  if (!response.ok || !response.body) throw new Error('The finished video could not be saved yet.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > MAX_UPLOAD_BYTES) throw new Error('The video exceeds the private storage file limit.');
      chunks.push(result.value);
    }
  } finally { await reader.cancel(); }
  if (!size) throw new Error('The video service supplied an empty file.');
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  // A stable private object key makes repeated/concurrent completion reads safe.
  await putObject(ownerId, `videos/${id}.mp4`, bytes.buffer, 'video/mp4');
  return `/api/public/video/${id}`;
}