import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireActiveUser } from '@/lib/active-user.server';
import { generateImage, createVideoJob } from '@/lib/app.functions';
import { encodeChatMedia } from '@/lib/chat-media';
import { CHAT_VIDEO_MODEL } from '@/lib/video-progress';
import { submitVideoPart } from '@/lib/video-submission';

export const createChatMedia = createServerFn({ method: 'POST' })
  .middleware([requireActiveUser])
  .validator((input: unknown) => z.object({
    conversationId: z.string().uuid(), prompt: z.string().min(1).max(4000),
    kind: z.enum(['image', 'video']), aspectRatio: z.enum(['1:1', '16:9', '9:16']),
    model: z.string().min(1).max(150).optional(),
    sourceUrl: z.string().max(8_000_000).regex(/^data:image\//).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: conversation, error } = await context.supabase.from('conversations').select('id')
      .eq('id', data.conversationId).eq('user_id', context.userId).maybeSingle();
    if (error || !conversation) throw new Error('This conversation is unavailable.');
    let content: string;
    if (data.kind === 'image') {
      const size = data.aspectRatio === '16:9' ? '1536x1024' : data.aspectRatio === '9:16' ? '1024x1536' : '1024x1024';
      const images = await generateImage({ data: { prompt: data.prompt, size, count: 1 } });
      const image = images[0];
      if (!image?.url) throw new Error('No image was returned.');
      content = encodeChatMedia({ kind: 'image', id: image.id, url: image.url, prompt: data.prompt });
    } else {
      const result = await submitVideoPart(() => createVideoJob({ data: { prompt: data.prompt, aspectRatio: data.aspectRatio, durationSeconds: 5,
        model: data.model ?? CHAT_VIDEO_MODEL,
        ...(data.sourceUrl ? { sourceUrl: data.sourceUrl, sourceKind: 'image' as const } : {}) } }));
      if (!result.ok) throw new Error(result.error);
      if (!result.job) throw new Error('The video could not be saved.');
      content = encodeChatMedia({ kind: 'video', id: result.job.id, prompt: data.prompt });
    }
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: message, error: saveError } = await supabaseAdmin.from('messages').insert({
      conversation_id: data.conversationId, user_id: context.userId, role: 'assistant', content,
    }).select('id, role, content, created_at').single();
    if (saveError || !message) throw new Error('Your media is saved in History, but could not be added to this chat.');
    await context.supabase.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', data.conversationId);
    return message;
  });