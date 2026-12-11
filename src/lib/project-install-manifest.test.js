import { describe, it, expect } from 'vitest';
import { projectInstallManifest } from './project-install-manifest';
describe('Project home-screen installation', () => {
  const content = JSON.stringify({ name: 'VibeSave', start_url: 'https://evil.test', scope: '/', icons: [{ src: '/icon.png' }, { src: 'https://pelluxai.com/icon.png' }] });
  it('opens only VibeSave on its custom domain', () => {
    const m = projectInstallManifest(content, 'VibeSave', '/', 'https://vibesave.xyz');
    expect(m.start_url).toBe('/'); expect(m.scope).toBe('/'); expect(m.id).toBe('/');
    expect(m.icons[0].src).toBe('https://vibesave.xyz/icon.png');
  });
  it('opens only the project path on shared Pellux hosting', () => {
    const m = projectInstallManifest(content, 'VibeSave', '/p/vibesave', 'https://vibesave.xyz');
    expect(m.start_url).toBe('/p/vibesave'); expect(m.scope).toBe('/p/vibesave');
  });
  it('retains uploaded HTTPS icons without a custom domain', () => {
    expect(projectInstallManifest(content, 'VibeSave', '/p/vibesave', null).icons).toEqual([{ src: 'https://pelluxai.com/icon.png' }]);
  });
  it('handles invalid manifests and refuses executable icon URLs', () => {
    expect(projectInstallManifest('null', 'VibeSave', '/', null).name).toBe('VibeSave');
    expect(projectInstallManifest('{bad', 'VibeSave', '/', null).display).toBe('standalone');
    expect(projectInstallManifest(JSON.stringify({icons:[{src:'javascript:alert(1)'},{src:'//evil.test/icon'}]}), 'VibeSave','/','https://vibesave.xyz').icons).toEqual([]);
  });
});