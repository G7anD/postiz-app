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
});
