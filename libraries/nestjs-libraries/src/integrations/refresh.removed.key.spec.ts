jest.mock('@gitroom/nestjs-libraries/integrations/integration.manager', () => ({ IntegrationManager: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/integrations/integration.service', () => ({ IntegrationService: class {} }));
jest.mock('nestjs-temporal-core', () => ({ TemporalService: class {} }));

import { RefreshIntegrationService } from './refresh.integration.service';

const channel = {
  id: 'int-1', organizationId: 'org-1', providerIdentifier: 'instagram-standalone', internalId: '1', rootInternalId: '1',
  name: 'Lily', picture: '', token: 'old', refreshToken: 'old-refresh',
} as any;

const service = (stored: unknown) => {
  const save = jest.fn();
  const manager = { getSocialIntegration: () => ({ refreshToken: async () => ({ accessToken: 'new', refreshToken: 'new-refresh', expiresIn: 60 }) }) };
  const integrations = { createOrUpdateIntegration: save, getIntegrationById: jest.fn().mockResolvedValue(stored) };
  return { save, refresh: () => new RefreshIntegrationService(manager as any, integrations as any, {} as any).refresh(channel) };
};

describe('a key taken away while a refresh is in flight', () => {
  it('is not put back', async () => {
    const s = service({ ...channel, token: '', refreshNeeded: true });
    await expect(s.refresh()).resolves.toBe(false);
    expect(s.save).not.toHaveBeenCalled();
  });

  it('a channel that still has its key is refreshed as before', async () => {
    const s = service(channel);
    await expect(s.refresh()).resolves.toMatchObject({ accessToken: 'new' });
    expect(s.save).toHaveBeenCalledTimes(1);
  });
});
