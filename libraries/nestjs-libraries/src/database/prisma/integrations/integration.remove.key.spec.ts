import { IntegrationRepository } from './integration.repository';

jest.mock('@gitroom/nestjs-libraries/database/prisma/prisma.service', () => ({
  PrismaRepository: class {},
}));
jest.mock('@gitroom/nestjs-libraries/services/encryption.service', () => ({
  EncryptionService: class {},
  ENCRYPTED_PREFIX: 'enc:',
  integrationEncryptedFields: [],
}));
// the real ones load file handling this runner cannot read, and none of it is used here
jest.mock('@gitroom/nestjs-libraries/upload/upload.factory', () => ({
  UploadFactory: { createStorage: () => ({}) },
}));
jest.mock('@gitroom/nestjs-libraries/dtos/plugs/plug.dto', () => ({ PlugDto: class {} }));
jest.mock('@gitroom/nestjs-libraries/dtos/integrations/integration.time.dto', () => ({ IntegrationTimeDto: class {} }));
jest.mock('@gitroom/nestjs-libraries/services/make.is', () => ({ makeId: () => 'x' }));

describe('IntegrationRepository.removeKey', () => {
  it('empties the key and stops the channel, only inside the organization, and writes nothing else', async () => {
    const update = jest.fn();
    // no post model at all: touching a post would throw
    const repository = new IntegrationRepository({ model: { integration: { update } } } as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any);
    await repository.removeKey('org-1', 'int-1');
    expect(update).toHaveBeenCalledWith({
      where: { id: 'int-1', organizationId: 'org-1' },
      data: { token: '', refreshToken: '', refreshNeeded: true },
    });
  });

  it('a refreshed key is written only over a channel that still has one and is not deleted', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const encryption = { encrypt: async (v: string) => `enc:${v}` };
    const repository = new IntegrationRepository({ model: { integration: { updateMany } } } as any, undefined as any, undefined as any, undefined as any, undefined as any, undefined as any, encryption as any);
    await expect(repository.saveRefreshedKey('org-1', 'int-1', 'new', '', 60)).resolves.toBe(false);
    const [{ where, data }] = updateMany.mock.calls[0];
    expect(where).toEqual({ id: 'int-1', organizationId: 'org-1', deletedAt: null, providerIdentifier: { startsWith: 'instagram' }, token: { not: '' } });
    expect(data).toMatchObject({ token: 'enc:new', refreshNeeded: false });
    expect(data).not.toHaveProperty('refreshToken');
    expect(data).not.toHaveProperty('deletedAt');
  });
});
