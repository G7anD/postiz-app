jest.mock('@gitroom/nestjs-libraries/database/prisma/integrations/integration.service', () => ({
  IntegrationService: class {},
}));
jest.mock('@gitroom/nestjs-libraries/integrations/social/facebook.provider', () => ({
  META_GRAPH_API_VERSION: 'v25.0',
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

import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import { PublicImportController } from './public.import.controller';

const TOKEN = 'EAABsecretkey0123456789abcdefgh';
const IG = '17841400000000001';
const org = { id: 'org-1' } as any;
const body = { token: TOKEN, instagramId: IG, username: 'avtomaktab' };
const request = (headers: Record<string, string> = {}, extra: object = {}) =>
  ({ headers: { host: 'nashrchi:5000', 'x-forwarded-for': '172.18.0.4', ...headers }, authOrgId: 'org-1', ...extra }) as any;
const channel = (over: object = {}) => ({ id: 'int-1', internalId: IG, providerIdentifier: 'instagram', profile: 'avtomaktab', ...over });

describe('PublicImportController', () => {
  const list = jest.fn();
  const save = jest.fn();
  const removeKey = jest.fn();
  const enable = jest.fn();
  const deleted = jest.fn();
  // nothing else of the service is given: a call to a post or delete method would throw
  const controller = new PublicImportController({ getIntegrationsList: list, createOrUpdateIntegration: save, removeKey, enableChannel: enable, hasDeletedIntegration: deleted } as any);
  const graph = jest.fn();
  const answer = (status: number, json: object) => ({ ok: status < 400, status, json: async () => json });

  beforeEach(() => {
    jest.resetAllMocks();
    process.env.BRENDI_IMPORT_HOSTS = 'nashrchi';
    global.fetch = graph as any;
    list.mockResolvedValue([channel()]);
    save.mockResolvedValue({ id: 'int-1', name: 'Avtomaktab', disabled: false });
    graph.mockResolvedValue(answer(200, { id: IG, username: 'avtomaktab', name: 'Avtomaktab', profile_picture_url: 'https://cdn.example/p.jpg' }));
  });
  afterAll(() => delete process.env.BRENDI_IMPORT_HOSTS);

  const run = (req = request(), b: object = body) => controller.importInstagram(org, req, b);

  it('never brings a deleted channel back: 409 with its own code, nothing saved or asked of Meta', async () => {
    list.mockResolvedValue([]);
    deleted.mockResolvedValue(true);
    await expect(run()).rejects.toMatchObject({ status: 409, response: { code: 'channel_deleted' } });
    expect(deleted).toHaveBeenCalledWith('org-1', IG);
    expect(save).not.toHaveBeenCalled();
    expect(graph).not.toHaveBeenCalled();
  });

  it('puts the key on the channel the organization already has, under the same id', async () => {
    await expect(run()).resolves.toEqual({ id: 'int-1', name: 'Avtomaktab', disabled: false, created: false });
    expect(save).toHaveBeenCalledTimes(1);
    const args = save.mock.calls[0];
    expect(args.slice(1, 4)).toEqual([false, 'org-1', 'Avtomaktab']);
    expect(args.slice(6, 9)).toEqual([IG, 'instagram', `${TOKEN}___${TOKEN}`]);
    for (const [url, init] of graph.mock.calls) {
      expect(url).not.toContain(TOKEN);
      expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    }
    expect(graph.mock.calls.map((c) => c[0])).toEqual([
      `https://graph.facebook.com/v25.0/${IG}?fields=id,username,name,profile_picture_url`,
      `https://graph.facebook.com/v25.0/${IG}/content_publishing_limit`,
    ]);
  });

  it('makes a channel when there is none', async () => {
    list.mockResolvedValue([]);
    await expect(run()).resolves.toMatchObject({ created: true });
  });

  it('is closed without the allowed host, from the public site and through a second proxy', async () => {
    for (const req of [request({ host: 'nashrchi.avtomaktab.com' }), request({ 'x-forwarded-for': '1.2.3.4, 172.18.0.1' })]) {
      await expect(run(req)).rejects.toMatchObject({ status: 404 });
    }
    process.env.BRENDI_IMPORT_HOSTS = '';
    await expect(run()).rejects.toMatchObject({ status: 404 });
    expect(list).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses an OAuth app token and a super admin acting for another organization', async () => {
    await expect(run(request({}, { isOAuthApp: true }))).rejects.toMatchObject({ status: 403 });
    await expect(run(request({}, { authOrgId: 'org-9' }))).rejects.toMatchObject({ status: 403 });
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a bad body', async () => {
    for (const b of [{}, { ...body, token: 'short' }, { ...body, token: `${TOKEN}___x` }, { ...body, instagramId: '1/../me' }, { ...body, username: 5 }]) {
      await expect(run(request(), b)).rejects.toMatchObject({ status: 400 });
    }
    expect(graph).not.toHaveBeenCalled();
  });

  it('refuses a channel of the other Instagram login and the same name under another id', async () => {
    list.mockResolvedValue([channel({ providerIdentifier: 'instagram-standalone' })]);
    await expect(run()).rejects.toMatchObject({ status: 409 });
    list.mockResolvedValue([channel({ internalId: '999999', providerIdentifier: 'instagram-standalone' })]);
    await expect(run()).rejects.toMatchObject({ status: 409 });
    expect(save).not.toHaveBeenCalled();
  });

  it('leaves the old key alone when Meta refuses the new one or answers for another account', async () => {
    graph.mockResolvedValueOnce(answer(400, { error: { message: TOKEN } }));
    await expect(run()).rejects.toMatchObject({ status: 422 });
    graph.mockResolvedValueOnce(answer(200, { id: IG, username: 'a' })).mockResolvedValueOnce(answer(403, {}));
    await expect(run()).rejects.toMatchObject({ status: 422 });
    graph.mockResolvedValue(answer(200, { id: '17841400000000999' }));
    await expect(run()).rejects.toMatchObject({ status: 422 });
    expect(save).not.toHaveBeenCalled();
  });

  it('says «later» when Meta did not answer or asks to wait, so the same key is tried again', async () => {
    for (const res of [answer(500, {}), answer(429, {}), answer(400, { error: { code: 4 } }), answer(403, { error: { code: 32 } })]) {
      graph.mockResolvedValue(res);
      await expect(run()).rejects.toMatchObject({ status: 502 });
    }
    graph.mockRejectedValue(new Error(TOKEN));
    await expect(run()).rejects.toMatchObject({ status: 502 });
    expect(save).not.toHaveBeenCalled();
  });

  it('switches a switched-off channel on again when the key is handed over', async () => {
    save.mockResolvedValue({ id: 'int-1', name: 'Avtomaktab', disabled: true });
    await expect(run()).resolves.toMatchObject({ disabled: false });
    expect(enable).toHaveBeenCalledWith('org-1', pricing.FREE.channel, 'int-1');
    // over the plan's channel limit: the channel stays off and the answer says so
    enable.mockRejectedValueOnce(new Error('You have reached the maximum number of channels'));
    await expect(run()).resolves.toMatchObject({ disabled: true });
    enable.mockClear();
    save.mockResolvedValue({ id: 'int-1', name: 'Avtomaktab', disabled: false });
    await run();
    expect(enable).not.toHaveBeenCalled();
  });

  const stop = (req = request(), b: object = { instagramId: IG, username: 'avtomaktab' }) => controller.stopInstagram(org, req, b as any);

  it('stops every channel of that account, under either login, and touches no other', async () => {
    list.mockResolvedValue([
      channel(),
      channel({ id: 'int-2', internalId: '999999', providerIdentifier: 'instagram-standalone', profile: 'Avtomaktab' }),
      channel({ id: 'int-3', internalId: '888888', profile: 'boshqa' }),
      channel({ id: 'int-4', internalId: IG, providerIdentifier: 'youtube', profile: 'avtomaktab' }),
    ]);
    await expect(stop()).resolves.toEqual({ ids: ['int-1', 'int-2'] });
    expect(list).toHaveBeenCalledWith('org-1');
    expect(removeKey.mock.calls).toEqual([['org-1', 'int-1'], ['org-1', 'int-2']]);
    expect(save).not.toHaveBeenCalled();
    expect(graph).not.toHaveBeenCalled();
  });

  it('an account with no channel is nothing to stop, and a failed write is not a success', async () => {
    list.mockResolvedValue([]);
    await expect(stop()).resolves.toEqual({ ids: [] });
    list.mockResolvedValue([channel()]);
    removeKey.mockRejectedValue(new Error('db'));
    await expect(stop()).rejects.toMatchObject({ status: 500 });
  });

  it('finds a channel by its own id when that is all the platform knows, and only an Instagram one', async () => {
    list.mockResolvedValue([channel(), channel({ id: 'yt-1', internalId: '777777', providerIdentifier: 'youtube', profile: 'x' })]);
    await expect(stop(request(), { id: 'int-1' })).resolves.toEqual({ ids: ['int-1'] });
    await expect(stop(request(), { id: 'yt-1' })).resolves.toEqual({ ids: [] });
    await expect(stop(request(), {})).rejects.toMatchObject({ status: 400 });
  });

  it('never touches a channel another brand of the organization holds', async () => {
    await expect(run(request(), { ...body, except: ['int-1'] })).rejects.toMatchObject({ status: 423 });
    expect(save).not.toHaveBeenCalled();
    await expect(stop(request(), { instagramId: IG, username: 'avtomaktab', except: ['int-1'] })).resolves.toEqual({ ids: [] });
    expect(removeKey).not.toHaveBeenCalled();
    await expect(stop(request(), { instagramId: IG, except: 'int-1' })).rejects.toMatchObject({ status: 400 });
    await expect(run(request(), { ...body, except: [1] })).rejects.toMatchObject({ status: 400 });
  });

  it('stopping is behind the same door as the import', async () => {
    await expect(stop(request({ host: 'nashrchi.avtomaktab.com' }))).rejects.toMatchObject({ status: 404 });
    await expect(stop(request({}, { authOrgId: 'org-9' }))).rejects.toMatchObject({ status: 403 });
    await expect(stop(request(), { instagramId: 'x' })).rejects.toMatchObject({ status: 400 });
    expect(removeKey).not.toHaveBeenCalled();
  });

  it('never puts the key in an answer or an error', async () => {
    const seen: unknown[] = [await run()];
    save.mockRejectedValue(new Error(`insert failed: ${TOKEN}`));
    const error = await run().catch((e) => e);
    seen.push(error.getResponse(), error.message);
    expect(error.status).toBe(500);
    expect(JSON.stringify(seen)).not.toContain(TOKEN);
  });
});
