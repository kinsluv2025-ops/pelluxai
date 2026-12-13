import { supabaseAdmin } from '@/integrations/supabase/client.server';

const PROJECT = '4cbbd551-5c10-459f-816c-90bfaa1ef40a';

const { data, error } = await supabaseAdmin
  .from('project_files')
  .select('path, content')
  .eq('project_id', PROJECT)
  .in('path', ['src/lib/adNetworks.ts', 'src/components/AdPlacements.tsx']);

if (error) {
  console.error('ERR', error.message);
} else {
  for (const f of data ?? []) {
    console.log('===== ' + f.path + ' =====');
    console.log(f.content ?? '(empty)');
  }
}
