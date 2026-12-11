import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { shareImageResponse } from '@/lib/project-share';

export const Route = createFileRoute('/api/public/project-share-image/$projectId')({
  server: { handlers: { GET: async ({ params }) => {
    if (!z.string().uuid().safeParse(params.projectId).success) return new Response('Not found', { status: 404 });
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    // Only intentionally published project images are public; no private generations are exposed.
    const { data } = await supabaseAdmin.from('projects').select('banner_url, icon_url')
      .eq('id', params.projectId).eq('is_published', true).maybeSingle();
    return shareImageResponse(data?.banner_url || data?.icon_url || null);
  } } },
});
