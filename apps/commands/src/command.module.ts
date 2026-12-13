import { Module } from '@nestjs/common';
import { CommandModule as ExternalCommandModule } from 'nestjs-command';
import { DatabaseModule } from '@gitroom/nestjs-libraries/database/prisma/database.module';
import { RefreshTokens } from './tasks/refresh.tokens';
import { ConfigurationTask } from './tasks/configuration';
import { AgentRun } from './tasks/agent.run';
import { CreateOrg } from './tasks/create.org';
import { getTemporalModule } from '@gitroom/nestjs-libraries/temporal/temporal.module';
import { AgentModule } from '@gitroom/nestjs-libraries/agent/agent.module';

@Module({
  // NotificationService (DatabaseModule) needs TemporalService; getTemporalModule(false) is the client only, no workers
  imports: [
    ExternalCommandModule,
    getTemporalModule(false),
    DatabaseModule,
    AgentModule,
  ],
  controllers: [],
  providers: [RefreshTokens, ConfigurationTask, AgentRun, CreateOrg],
  get exports() {
    return [...this.imports, ...this.providers];
  },
})
export class CommandModule {}
