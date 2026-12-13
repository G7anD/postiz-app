import {
  Body,
  Controller,
  Get,
  HttpException,
  Param,
  Post,
  Query,
  UseFilters,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { CheckPolicies } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions,
  Sections,
} from '@gitroom/backend/services/auth/permissions/permission.exception.class';
import { NotEnoughScopesFilter } from '@gitroom/nestjs-libraries/integrations/integration.missing.scopes';
import { ConnectIntegrationDto } from '@gitroom/nestjs-libraries/dtos/integrations/connect.integration.dto';
import { SocialConnectService } from '@gitroom/nestjs-libraries/integrations/social.connect.service';
import { TelegramProvider } from '@gitroom/nestjs-libraries/integrations/social/telegram.provider';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';

// API-key versions of the connect steps that the web UI does with a login
// session, so that another application can connect channels for an
// organization through the public API alone.
@ApiTags('Public API')
@Controller('/public/v1')
export class PublicConnectController {
  constructor(private _socialConnectService: SocialConnectService) {}

  // API-key copy of GET /integrations/telegram/updates: finds the chat where
  // `/connect <word>` was written (the bot has to be an admin there).
  @Get('/telegram/updates')
  @CheckPolicies([AuthorizationActions.Create, Sections.CHANNEL])
  async getTelegramUpdates(
    @Query() query: { word: string; id?: number }
  ) {
    if (!query?.word) {
      throw new HttpException({ msg: 'word is required' }, 400);
    }

    return new TelegramProvider().getBotId(query);
  }

  // Wraps POST /integrations/social-connect/:integration. That route needs no
  // login (whoever knows the state connects the channel to the organization
  // that created it); here the state must belong to the calling organization.
  // The check runs before anything is consumed, so a wrong caller does not
  // burn the state.
  @Post('/social/:integration/connect')
  @CheckPolicies([AuthorizationActions.Create, Sections.CHANNEL])
  @UseFilters(new NotEnoughScopesFilter())
  async connectSocialMedia(
    @GetOrgFromRequest() org: Organization,
    @Param('integration') integration: string,
    @Body() body: ConnectIntegrationDto
  ) {
    const stateOrganization = await ioRedis.get(`organization:${body.state}`);

    // A missing state falls through to the shared logic, which answers with
    // the same "expired or already used" error as the session-less route
    if (stateOrganization && stateOrganization !== org.id) {
      throw new HttpException(
        { msg: 'This connection state does not belong to your organization' },
        403
      );
    }

    return this._socialConnectService.connectSocialMedia(integration, body);
  }
}
