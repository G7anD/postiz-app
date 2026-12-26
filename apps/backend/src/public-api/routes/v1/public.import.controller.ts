import { Body, Controller, HttpException, Post, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { Request } from 'express';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { CheckPolicies } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions,
  Sections,
} from '@gitroom/backend/services/auth/permissions/permission.exception.class';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { META_GRAPH_API_VERSION } from '@gitroom/nestjs-libraries/integrations/social/facebook.provider';

// brendi.uz internal module: the platform already holds a Meta key for an
// Instagram account (one login for the whole platform) and hands it over, so
// the person does not log in a second time here. The key goes onto the channel
// the organization already has (same Instagram id), so queued and published
// posts stay; otherwise a channel is made.
//
// The route is closed unless BRENDI_IMPORT_HOSTS names the host it is called
// by on the internal network, and it takes an organization API key only.

const GRAPH = `https://graph.facebook.com/${META_GRAPH_API_VERSION}`;
const TIMEZONE_MINUTES = 300; // Tashkent, the same the platform sends when it connects a channel
// Meta's codes for «too many requests» and «try again»: these say nothing about the key
const LATER_CODES = new Set([1, 2, 4, 17, 32, 613, 80002, 80006, 80007]);

interface ImportBody {
  token?: unknown;
  instagramId?: unknown;
  username?: unknown;
}

// Reached the way the platform reaches it: by an internal host name and
// through one proxy only. A request from the public site arrives with the
// public host and with two addresses in X-Forwarded-For.
const internalCall = (req: Request): boolean => {
  const allowed = (process.env.BRENDI_IMPORT_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const host = String(req.headers.host || '')
    .toLowerCase()
    .replace(/:\d+$/, '');
  const forwarded = String(req.headers['x-forwarded-for'] || '');
  return allowed.includes(host) && !forwarded.includes(',');
};

@ApiExcludeController()
@Controller('/public/v1')
export class PublicImportController {
  constructor(private _integrationService: IntegrationService) {}

  @Post('/integrations/instagram/import')
  @CheckPolicies([AuthorizationActions.Create, Sections.CHANNEL])
  async importInstagram(
    @GetOrgFromRequest() org: Organization,
    @Req() req: Request,
    @Body() body: ImportBody
  ) {
    if (!internalCall(req)) {
      throw new HttpException({ msg: 'Not found' }, 404);
    }

    // neither an OAuth app token nor a super admin acting for another organization
    const { isOAuthApp, authOrgId } = req as Request & {
      isOAuthApp?: boolean;
      authOrgId?: string;
    };
    if (isOAuthApp || (authOrgId && authOrgId !== org.id)) {
      throw new HttpException({ msg: 'Unauthorized' }, 403);
    }

    const { token, instagramId, username } = body || {};
    if (
      typeof token !== 'string' ||
      !/^\S{20,2000}$/.test(token) ||
      token.includes('___') ||
      typeof instagramId !== 'string' ||
      !/^\d{5,30}$/.test(instagramId) ||
      typeof username !== 'string' ||
      username.length > 100
    ) {
      throw new HttpException({ msg: 'token, instagramId and username are required' }, 400);
    }

    const channels = await this._integrationService.getIntegrationsList(org.id);
    const existing = channels.find((c) => c.internalId === instagramId);
    const sameName = (c: { profile?: string | null }) =>
      !!username && (c.profile || '').toLowerCase() === username.toLowerCase();
    // A channel of the other Instagram login, or the same account under
    // another id: taking it over (or making a twin) is not clearly safe.
    if (
      existing
        ? existing.providerIdentifier !== 'instagram'
        : channels.some((c) => c.providerIdentifier.startsWith('instagram') && sameName(c))
    ) {
      throw new HttpException({ msg: 'This account is connected in another way' }, 409);
    }

    // the key is checked before anything is overwritten
    const account = await this.graph(`/${instagramId}?fields=id,username,name,profile_picture_url`, token);
    await this.graph(`/${instagramId}/content_publishing_limit`, token);
    if (String(account.id) !== instagramId) {
      throw new HttpException({ msg: 'The key does not work for this account' }, 422);
    }

    const profile = typeof account.username === 'string' ? account.username : username;
    const picture =
      typeof account.profile_picture_url === 'string' && account.profile_picture_url.startsWith('https://')
        ? account.profile_picture_url
        : undefined;

    let saved: { id: string; name: string; disabled?: boolean };
    try {
      saved = await this._integrationService.createOrUpdateIntegration(
        undefined,
        false,
        org.id,
        (typeof account.name === 'string' && account.name) || profile,
        picture,
        'social',
        instagramId,
        'instagram',
        // the Instagram provider reads `pageToken___userToken`; one key is both
        `${token}___${token}`,
        '',
        undefined,
        profile,
        false,
        undefined,
        TIMEZONE_MINUTES
      );
    } catch {
      // a database error text could carry the values that were being written
      throw new HttpException({ msg: 'Could not save the channel' }, 500);
    }

    return { id: saved.id, name: saved.name, disabled: !!saved.disabled, created: !existing };
  }

  // 422: Meta refused the key, so the same key will not work later. 502: Meta did not answer or asked to wait.
  private async graph(path: string, token: string): Promise<Record<string, unknown>> {
    let refused = false;
    try {
      // the key travels in the header, never in the address
      const res = await fetch(`${GRAPH}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        return (await res.json()) as Record<string, unknown>;
      }
      if (res.status < 500 && res.status !== 429) {
        const body = (await res.json().catch(() => null)) as { error?: { code?: number } } | null;
        refused = !LATER_CODES.has(body?.error?.code as number);
      }
    } catch {
      // nothing of the request or the answer is passed on
    }
    throw refused
      ? new HttpException({ msg: 'The key does not work for this account' }, 422)
      : new HttpException({ msg: 'Meta did not answer' }, 502);
  }
}
