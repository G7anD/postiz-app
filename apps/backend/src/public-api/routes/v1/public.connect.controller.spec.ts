const getBotId = jest.fn();
jest.mock('@gitroom/nestjs-libraries/integrations/social/telegram.provider', () => ({
  TelegramProvider: jest.fn().mockImplementation(() => ({ getBotId })),
}));
const redisGet = jest.fn();
jest.mock('@gitroom/nestjs-libraries/redis/redis.service', () => ({
  ioRedis: { get: (...args: unknown[]) => redisGet(...args) },
}));
jest.mock('@gitroom/nestjs-libraries/integrations/social.connect.service', () => ({
  SocialConnectService: class {},
}));
jest.mock('@gitroom/nestjs-libraries/user/org.from.request', () => ({
  GetOrgFromRequest: () => () => undefined,
}));
jest.mock('@gitroom/backend/services/auth/permissions/permissions.ability', () => ({
  CheckPolicies: () => () => undefined,
}));
jest.mock('@gitroom/backend/services/auth/permissions/permission.exception.class', () => ({
  AuthorizationActions: { Create: 'create' },
  Sections: { CHANNEL: 'channel' },
}));

import { PublicConnectController } from './public.connect.controller';

describe('PublicConnectController', () => {
  const connect = jest.fn();
  const controller = new PublicConnectController({
    connectSocialMedia: connect,
  } as any);
  const org = { id: 'org-1' } as any;
  const body = { state: 'abc', code: '-100123', timezone: '0' };

  beforeEach(() => jest.clearAllMocks());

  describe('GET /telegram/updates', () => {
    it('passes the query to the Telegram provider', async () => {
      getBotId.mockResolvedValue({ chatId: -100123 });
      await expect(
        controller.getTelegramUpdates({ word: 'secret', id: 5 })
      ).resolves.toEqual({ chatId: -100123 });
      expect(getBotId).toHaveBeenCalledWith({ word: 'secret', id: 5 });
    });

    it('requires a word', async () => {
      await expect(
        controller.getTelegramUpdates({} as any)
      ).rejects.toMatchObject({ status: 400 });
      expect(getBotId).not.toHaveBeenCalled();
    });
  });

  describe('POST /social/:integration/connect', () => {
    it('connects when the state belongs to the calling organization', async () => {
      redisGet.mockResolvedValue('org-1');
      connect.mockResolvedValue({ id: 'integration-1', pages: [] });

      await expect(
        controller.connectSocialMedia(org, 'telegram', body)
      ).resolves.toEqual({ id: 'integration-1', pages: [] });
      expect(redisGet).toHaveBeenCalledWith('organization:abc');
      expect(connect).toHaveBeenCalledWith('telegram', body);
    });

    it('answers 403 and consumes nothing when another organization made the state', async () => {
      redisGet.mockResolvedValue('org-2');

      await expect(
        controller.connectSocialMedia(org, 'telegram', body)
      ).rejects.toMatchObject({ status: 403 });
      expect(connect).not.toHaveBeenCalled();
    });

    it('hands an unknown or expired state to the shared logic (same 400 as the session-less route)', async () => {
      redisGet.mockResolvedValue(null);
      connect.mockRejectedValue(new Error('expired'));

      await expect(
        controller.connectSocialMedia(org, 'telegram', body)
      ).rejects.toThrow('expired');
      expect(connect).toHaveBeenCalledWith('telegram', body);
    });
  });
});
