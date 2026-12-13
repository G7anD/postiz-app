import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { LocalStorage } from './local.storage';

// file-type is ESM-only; the bytes are a real PNG, only the sniffing is stubbed
jest.mock('file-type', () => ({
  fileTypeFromBuffer: async () => ({ mime: 'image/png', ext: 'png' }),
}));

// 1x1 transparent PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

describe('LocalStorage public urls', () => {
  const original = { ...process.env };
  let dir: string;
  let storage: LocalStorage;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'postiz-uploads-'));
    storage = new LocalStorage(dir);
    process.env.FRONTEND_URL = 'https://nashrchi.example.com';
    delete process.env.PUBLIC_BASE_URL;
  });
  afterEach(() => {
    process.env = { ...original };
    rmSync(dir, { recursive: true, force: true });
  });

  const upload = () =>
    storage.uploadFile({ buffer: PNG } as Express.Multer.File);

  it('new media uses FRONTEND_URL while PUBLIC_BASE_URL is not set', async () => {
    const { path } = await upload();
    expect(path).toMatch(
      /^https:\/\/nashrchi\.example\.com\/uploads\/\d{4}\/\d{2}\/\d{2}\/[0-9a-f]{32,}\.png$/
    );
  });

  it('new media uses PUBLIC_BASE_URL when set', async () => {
    process.env.PUBLIC_BASE_URL = 'https://brendi.uz';
    const { path } = await upload();
    expect(path).toMatch(
      /^https:\/\/brendi\.uz\/uploads\/\d{4}\/\d{2}\/\d{2}\/[0-9a-f]{32,}\.png$/
    );
  });

  it('removes a file by either public prefix', async () => {
    const old = await upload();
    process.env.PUBLIC_BASE_URL = 'https://brendi.uz';
    const fresh = await upload();

    const walk = (folder: string): string[] =>
      readdirSync(folder).flatMap((name) => {
        const full = join(folder, name);
        return statSync(full).isDirectory() ? walk(full) : [full];
      });
    const files = () => walk(dir).filter((f) => f.endsWith('.png'));
    expect(files()).toHaveLength(2);

    await storage.removeFile(old.path); // saved under FRONTEND_URL
    expect(files()).toHaveLength(1);
    await storage.removeFile(fresh.path); // saved under PUBLIC_BASE_URL
    expect(files()).toHaveLength(0);
  });

  it('still refuses paths outside the upload directory', async () => {
    process.env.PUBLIC_BASE_URL = 'https://brendi.uz';
    await expect(
      storage.removeFile('https://brendi.uz/uploads/../../etc/passwd')
    ).rejects.toThrow('Unsafe file path');
    expect(existsSync(dir)).toBe(true);
  });
});
