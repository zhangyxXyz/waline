import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getAdminRedirect } from '../src/utils/login-redirect.js';
import request from '../src/utils/request.js';

vi.mock(import('../src/i18n.js'), () => ({ default: { language: 'zh-CN' } }));

const setup = (pathname, response) => {
  onTestFinished(() => vi.unstubAllGlobals());
  vi.stubGlobal('window', { TOKEN: 'expired', serverURL: '/nested/api/' });
  vi.stubGlobal('location', { pathname, href: pathname });
  vi.stubGlobal('sessionStorage', { removeItem: vi.fn() });
  vi.stubGlobal('localStorage', { removeItem: vi.fn() });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
};

describe('dashboard session redirects', () => {
  it.each([
    ['/ui/mail', new Response(null, { status: 401 })],
    ['/ui/visits', Response.json({ errno: 401 })],
  ])('returns to %s under a deployment prefix after login', async (path, response) => {
    setup(`/nested${path}`, response);
    await expect(request('settings')).rejects.toMatchObject({ status: 401 });
    expect(window.TOKEN).toBeUndefined();
    expect(sessionStorage.removeItem).toHaveBeenCalledWith('TOKEN');
    expect(localStorage.removeItem).toHaveBeenCalledWith('TOKEN');
    const login = new URL(location.href, 'https://admin.example');
    expect(login.pathname).toBe('/nested/ui/login');
    expect(getAdminRedirect(login.searchParams.get('redirect'), login.origin)).toBe(path);
  });

  it('does not loop when the login page receives an unauthorized response', async () => {
    setup('/nested/ui/login', new Response(null, { status: 401 }));
    await expect(request('token')).rejects.toMatchObject({ status: 401 });
    expect(location.href).toBe('/nested/ui/login');
  });
});
