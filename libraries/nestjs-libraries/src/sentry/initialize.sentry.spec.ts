jest.mock('@sentry/nestjs', () => ({}));
jest.mock('@sentry/profiling-node', () => ({}));

import { withoutImportBody } from './initialize.sentry';

describe('withoutImportBody', () => {
  it('drops the body of the Instagram import and keeps every other one', () => {
    const imported = { request: { url: 'http://nashrchi:5000/public/v1/integrations/instagram/import', data: { token: 'secret' } } };
    expect(withoutImportBody(imported).request).toEqual({ url: imported.request.url });
    const other = { request: { url: 'http://x/public/v1/posts', data: { a: 1 } } };
    expect(withoutImportBody(other).request.data).toEqual({ a: 1 });
    expect(withoutImportBody({})).toEqual({});
  });
});
