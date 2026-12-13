// The Telegram local-file check and the channel OAuth redirect URIs follow
// PUBLIC_BASE_URL (falling back to FRONTEND_URL). The login redirect of the
// web UI (GoogleProvider) is deliberately not part of this.
jest.mock('node-telegram-bot-api', () => jest.fn().mockImplementation(() => ({})));

import { TelegramProvider } from './telegram.provider';
import { InstagramProvider } from './instagram.provider';
import { FacebookProvider } from './facebook.provider';
import { YoutubeProvider } from './youtube.provider';
import { GoogleProvider } from '@gitroom/backend/services/auth/providers/google.provider';

const decoded = (url: string) =>
  decodeURIComponent(new URL(url).searchParams.get('redirect_uri') || '');

describe('PUBLIC_BASE_URL in providers', () => {
  const original = { ...process.env };
  const fetchMock = jest.fn();

  beforeEach(() => {
    process.env.FRONTEND_URL = 'https://nashrchi.example.com';
    process.env.UPLOAD_DIRECTORY = '/uploads';
    process.env.FACEBOOK_APP_ID = 'app';
    process.env.FACEBOOK_APP_SECRET = 'secret';
    process.env.YOUTUBE_CLIENT_ID = 'yt';
    process.env.YOUTUBE_CLIENT_SECRET = 'yts';
    delete process.env.PUBLIC_BASE_URL;
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ json: async () => ({}) });
    (global as any).fetch = fetchMock;
  });
  afterEach(() => {
    process.env = { ...original };
  });

  describe('Telegram local media', () => {
    const media = (path: string) =>
      (new TelegramProvider() as any).processMedia([{ path }])[0].media;

    it('reads files under either public base from disk, not by url', () => {
      process.env.PUBLIC_BASE_URL = 'https://brendi.uz';
      expect(media('https://brendi.uz/uploads/2026/12/13/new.png')).toBe(
        '/uploads/2026/12/13/new.png'
      );
      expect(
        media('https://nashrchi.example.com/uploads/2026/11/01/old.png')
      ).toBe('/uploads/2026/11/01/old.png');
    });

    it('keeps foreign urls as urls', () => {
      process.env.PUBLIC_BASE_URL = 'https://brendi.uz';
      expect(media('https://cdn.example.com/a.png')).toBe(
        'https://cdn.example.com/a.png'
      );
      expect(media('https://brendi.uz.evil.com/uploads/a.png')).toBe(
        'https://brendi.uz.evil.com/uploads/a.png'
      );
    });

    it('old behaviour: only FRONTEND_URL is local without PUBLIC_BASE_URL', () => {
      expect(media('https://nashrchi.example.com/uploads/a.png')).toBe(
        '/uploads/a.png'
      );
      expect(media('https://brendi.uz/uploads/a.png')).toBe(
        'https://brendi.uz/uploads/a.png'
      );
    });
  });

  describe.each([
    ['instagram', () => new InstagramProvider()],
    ['facebook', () => new FacebookProvider()],
  ])('%s redirect URI', (name, make) => {
    const authRedirect = async (refresh?: string) => {
      // only the first request (the token exchange) matters; what follows is not stubbed
      await (make() as any)
        .authenticate({ code: 'c', codeVerifier: 'v', refresh })
        .catch(() => undefined);
      return decoded(fetchMock.mock.calls[0][0]);
    };

    it('is the FRONTEND_URL callback without PUBLIC_BASE_URL, identical in both steps', async () => {
      const expected = `https://nashrchi.example.com/integrations/social/${name}`;
      expect(decoded((await make().generateAuthUrl()).url)).toBe(expected);
      expect(await authRedirect()).toBe(expected);
    });

    it('is the PUBLIC_BASE_URL callback when set, identical in both steps', async () => {
      process.env.PUBLIC_BASE_URL = 'https://brendi.uz';
      const expected = `https://brendi.uz/integrations/social/${name}`;
      expect(decoded((await make().generateAuthUrl()).url)).toBe(expected);
      expect(await authRedirect()).toBe(expected);
    });

    it('keeps the refresh query on the token exchange', async () => {
      process.env.PUBLIC_BASE_URL = 'https://brendi.uz';
      expect(await authRedirect('123')).toBe(
        `https://brendi.uz/integrations/social/${name}?refresh=123`
      );
    });
  });

  describe('youtube redirect URI', () => {
    it('follows PUBLIC_BASE_URL, FRONTEND_URL otherwise', async () => {
      const url = async () => (await new YoutubeProvider().generateAuthUrl()).url;
      expect(decoded(await url())).toBe(
        'https://nashrchi.example.com/integrations/social/youtube'
      );
      process.env.PUBLIC_BASE_URL = 'https://brendi.uz';
      expect(decoded(await url())).toBe(
        'https://brendi.uz/integrations/social/youtube'
      );
    });
  });

  it('the Google LOGIN redirect of the web UI is not affected by PUBLIC_BASE_URL', () => {
    process.env.PUBLIC_BASE_URL = 'https://brendi.uz';
    const url = new GoogleProvider().generateLink();
    expect(decoded(url)).toBe(
      'https://nashrchi.example.com/integrations/social/youtube'
    );
  });
});
