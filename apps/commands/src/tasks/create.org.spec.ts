jest.mock('@gitroom/nestjs-libraries/database/prisma/organizations/organization.service', () => ({
  OrganizationService: class {},
}));
import {
  CreateOrg,
  OrgNameTakenError,
  createOrganization,
  serviceUserEmail,
} from './create.org';

const makeService = (overrides: Record<string, unknown> = {}) => ({
  getOrgByName: jest.fn().mockResolvedValue(null),
  createOrgAndUser: jest.fn().mockResolvedValue({ id: 'org-1', users: [] }),
  getOrgById: jest.fn().mockResolvedValue({ id: 'org-1', apiKey: 'KEY123' }),
  ...overrides,
});

describe('create-org', () => {
  it('builds an undeliverable, slugged service user email', () => {
    expect(serviceUserEmail('Lily Art Studio')).toBe(
      'service+lily-art-studio@postiz.invalid'
    );
    expect(serviceUserEmail('  ###  ')).toBe('service+org@postiz.invalid');
  });

  it('creates the organization with a password-less service user and returns id + key', async () => {
    const service = makeService();
    await expect(
      createOrganization(service as any, ' Lily Art Studio ')
    ).resolves.toEqual({ id: 'org-1', apiKey: 'KEY123' });

    expect(service.getOrgByName).toHaveBeenCalledWith('Lily Art Studio');
    const [body] = service.createOrgAndUser.mock.calls[0];
    expect(body).toMatchObject({
      company: 'Lily Art Studio',
      email: 'service+lily-art-studio@postiz.invalid',
      password: '',
      provider: 'LOCAL',
    });
  });

  it('refuses a taken name without creating anything', async () => {
    const service = makeService({
      getOrgByName: jest.fn().mockResolvedValue({ id: 'x' }),
    });
    await expect(
      createOrganization(service as any, 'Lily Art Studio')
    ).rejects.toBeInstanceOf(OrgNameTakenError);
    expect(service.createOrgAndUser).not.toHaveBeenCalled();
  });

  it('rejects too short or too long names', async () => {
    const service = makeService();
    await expect(createOrganization(service as any, 'ab')).rejects.toThrow(
      '--name'
    );
    await expect(
      createOrganization(service as any, 'x'.repeat(129))
    ).rejects.toThrow('--name');
    expect(service.createOrgAndUser).not.toHaveBeenCalled();
  });

  describe('command output', () => {
    let out: jest.SpyInstance;
    let err: jest.SpyInstance;
    beforeEach(() => {
      out = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
      err = jest.spyOn(process.stderr, 'write').mockReturnValue(true);
      process.exitCode = undefined;
    });
    afterEach(() => {
      out.mockRestore();
      err.mockRestore();
      process.exitCode = undefined;
    });

    it('prints the id and key to stdout once and nothing to stderr', async () => {
      const command = new CreateOrg(makeService() as any);
      command.exit = jest.fn();
      await command.create('Lily Art Studio');
      expect(command.exit).toHaveBeenCalledTimes(1);
      expect(out).toHaveBeenCalledTimes(1);
      expect(out).toHaveBeenCalledWith('ORG_ID=org-1\nAPI_KEY=KEY123\n');
      expect(err).not.toHaveBeenCalled();
      expect(process.exitCode).toBeUndefined();
    });

    it('fails with exit code 1, no key on stdout, when the name is taken', async () => {
      const service = makeService({
        getOrgByName: jest.fn().mockResolvedValue({ id: 'x' }),
      });
      const command = new CreateOrg(service as any);
      command.exit = jest.fn();
      await command.create('Lily Art Studio');
      expect(out).not.toHaveBeenCalled();
      expect(String(err.mock.calls[0][0])).toContain('already exists');
      expect(process.exitCode).toBe(1);
    });
  });
});
