const prefixes = ['amber', 'apex', 'azure', 'bright', 'clear', 'cloud', 'coral', 'delta', 'echo', 'ember', 'fresh', 'green', 'lunar', 'mint', 'nova', 'opal', 'orbit', 'pixel', 'prime', 'silver', 'solar', 'swift', 'terra', 'vivid', 'zen'];
const suffixes = ['atlas', 'base', 'beam', 'bridge', 'craft', 'flow', 'forge', 'grid', 'harbor', 'hub', 'lab', 'link', 'nest', 'path', 'pulse', 'spark', 'stack', 'studio', 'vault', 'wave'];

/** Example names only; these do not assert availability or ownership. */
export function makeDomainSamples() {
  return prefixes.flatMap(prefix => suffixes.flatMap(suffix => ['com', 'ai'].map(tld => ({
    name: `${prefix}${suffix}.${tld}`,
    price_cents: 99,
    category: tld === 'ai' ? 'AI' : 'Business',
    description: 'Example name only — ownership and availability are unverified. Not for sale.',
    status: 'Available',
    is_demo: true,
  }))));
}

export function sampleInsertSql(projectId: string) {
  if (!/^[0-9a-f-]{36}$/.test(projectId)) throw new Error('Invalid project ID');
  const values = makeDomainSamples().map(d => `('${projectId}','${d.name}',${d.price_cents},'${d.category}','${d.description}','${d.status}',true)`).join(',\n');
  return `INSERT INTO public.domain_listings (project_id,name,price_cents,category,description,status,is_demo) VALUES\n${values}\nON CONFLICT (project_id,name) DO NOTHING;`;
}