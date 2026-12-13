import {
  knownPublicBaseUrls,
  publicBaseUrl,
  socialRedirectUri,
  stripKnownPublicBase,
} from './public.base.url';

describe('public.base.url', () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
  });

  describe('PUBLIC_BASE_URL not set (old behaviour)', () => {
    beforeEach(() => {
      delete process.env.PUBLIC_BASE_URL;
      process.env.FRONTEND_URL = 'https://nashrchi.example.com';
    });

    it('publicBaseUrl is FRONTEND_URL exactly as set', () => {
      expect(publicBaseUrl()).toBe('https://nashrchi.example.com');
      process.env.FRONTEND_URL = 'https://nashrchi.example.com/';
      expect(publicBaseUrl()).toBe('https://nashrchi.example.com/');
    });

    it('an empty PUBLIC_BASE_URL counts as not set', () => {
      process.env.PUBLIC_BASE_URL = '  ';
      expect(publicBaseUrl()).toBe('https://nashrchi.example.com');
    });

    it('socialRedirectUri is the FRONTEND_URL callback', () => {
      expect(socialRedirectUri('instagram')).toBe(
        'https://nashrchi.example.com/integrations/social/instagram'
      );
    });

    it('knows only FRONTEND_URL', () => {
      expect(knownPublicBaseUrls()).toEqual(['https://nashrchi.example.com']);
    });
  });

  describe('PUBLIC_BASE_URL set', () => {
    beforeEach(() => {
      process.env.PUBLIC_BASE_URL = 'https://brendi.uz/';
      process.env.FRONTEND_URL = 'https://nashrchi.example.com';
    });

    it('is used for new urls, without a trailing slash', () => {
      expect(publicBaseUrl()).toBe('https://brendi.uz');
      expect(socialRedirectUri('youtube')).toBe(
        'https://brendi.uz/integrations/social/youtube'
      );
    });

    it('the env is read on every call', () => {
      process.env.PUBLIC_BASE_URL = 'https://other.example.com';
      expect(publicBaseUrl()).toBe('https://other.example.com');
    });

    it('knows both bases, new one first, and deduplicates', () => {
      expect(knownPublicBaseUrls()).toEqual([
        'https://brendi.uz',
        'https://nashrchi.example.com',
      ]);
      process.env.FRONTEND_URL = 'https://brendi.uz';
      expect(knownPublicBaseUrls()).toEqual(['https://brendi.uz']);
    });

    it('strips either base and keeps the /uploads path', () => {
      expect(
        stripKnownPublicBase('https://brendi.uz/uploads/2026/12/13/a.mp4')
      ).toBe('/uploads/2026/12/13/a.mp4');
      expect(
        stripKnownPublicBase(
          'https://nashrchi.example.com/uploads/2026/11/01/b.mp4'
        )
      ).toBe('/uploads/2026/11/01/b.mp4');
    });

    it('does not strip foreign urls or lookalike hosts', () => {
      expect(stripKnownPublicBase('https://brendi.uz.evil.com/uploads/a.mp4')).toBe(
        undefined
      );
      expect(stripKnownPublicBase('https://cdn.example.com/a.mp4')).toBe(
        undefined
      );
      expect(stripKnownPublicBase('/uploads/a.mp4')).toBe(undefined);
    });
  });

  it('uses the fallback only when no base is configured', () => {
    delete process.env.PUBLIC_BASE_URL;
    delete process.env.FRONTEND_URL;
    expect(knownPublicBaseUrls()).toEqual([]);
    expect(stripKnownPublicBase('http://localhost:5000/uploads/a.png', 'http://localhost:5000')).toBe(
      '/uploads/a.png'
    );
    process.env.FRONTEND_URL = 'https://x.example.com';
    expect(stripKnownPublicBase('http://localhost:5000/uploads/a.png', 'http://localhost:5000')).toBe(
      undefined
    );
  });

  it('a FRONTEND_URL with a trailing slash still matches like before', () => {
    delete process.env.PUBLIC_BASE_URL;
    process.env.FRONTEND_URL = 'https://x.example.com/';
    expect(stripKnownPublicBase('https://x.example.com/uploads/a.png')).toBe(
      'uploads/a.png'
    );
  });
});
