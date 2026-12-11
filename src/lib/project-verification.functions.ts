import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireActiveUser } from './active-user.server';

export const checkProjectVerification = createServerFn({ method: 'POST' })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: project, error } = await context.supabase.from('projects')
      .select('id, custom_domain, custom_domain_verified, is_published').eq('id', data.projectId).eq('user_id', context.userId).single();
    if (error || !project) throw new Error('Project unavailable.');
    if (!project.is_published) throw new Error('Publish this project before checking its public verification.');
    if (!project.custom_domain || !project.custom_domain_verified) throw new Error('Connect and verify the project’s custom domain first.');
    const { checkDomain } = await import('./domain-health.server');
    const health = await checkDomain(project.custom_domain, project.id);
    if (!health.checks.some(c => c.name === 'SSL' && c.level === 'ok')) throw new Error('Public DNS or HTTPS could not be confirmed. Try again later.');
    const { data: files, error: fileError } = await context.supabase.from('project_files').select('path, content').eq('project_id', project.id).order('path').limit(1000);
    if (fileError) throw new Error('Could not read saved verification files.');
    const { probeVerification, probeInstall } = await import('./project-verification.server');
    const url = `https://${project.custom_domain}/`;
    return { url, checkedAt: new Date().toISOString(), checks: [...await probeVerification(url, files ?? []), ...await probeInstall(url, files ?? [])] };
  });
