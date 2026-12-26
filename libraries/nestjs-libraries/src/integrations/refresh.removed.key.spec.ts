jest.mock('@gitroom/nestjs-libraries/integrations/integration.manager', () => ({ IntegrationManager: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/integrations/integration.service', () => ({ IntegrationService: class {} }));
jest.mock('nestjs-temporal-core', () => ({ TemporalService: class {} }));

import { RefreshIntegrationService } from './refresh.integration.service';

const channel = (providerIdentifier: string) => ({
  id: 'int-1', organizationId: 'org-1', providerIdentifier, internalId: '1', rootInternalId: '1',
  name: 'Lily', picture: '', token: 'old', refreshToken: 'old-refresh',
}) as any;

const service = (kept: boolean) => {
  const save = jest.fn();
  const saveKey = jest.fn().mockResolvedValue(kept);
  const manager = { getSocialIntegration: () => ({ refreshToken: async () => ({ accessToken: 'new', refreshToken: 'new-refresh', expiresIn: 60 }) }) };
  const integrations = { createOrUpdateIntegration: save, saveRefreshedKey: saveKey };
  const refresh = (provider: string) => new RefreshIntegrationService(manager as any, integrations as any, {} as any).refresh(channel(provider));
  return { save, saveKey, refresh };
};

describe('refreshing an Instagram key', () => {
  it('writes nothing over a key that was taken away', async () => {
    const s = service(false);
    await expect(s.refresh('instagram-standalone')).resolves.toBe(false);
    expect(s.save).not.toHaveBeenCalled();
  });

  it('saves the new key of a channel that still has one', async () => {
    const s = service(true);
    await expect(s.refresh('instagram-standalone')).resolves.toMatchObject({ accessToken: 'new' });
    expect(s.saveKey).toHaveBeenCalledWith('org-1', 'int-1', 'new', 'new-refresh', 60);
  });

  it('other networks are refreshed as before', async () => {
    const s = service(false);
    await expect(s.refresh('linkedin')).resolves.toMatchObject({ accessToken: 'new' });
    expect(s.save).toHaveBeenCalledTimes(1);
  });
});
