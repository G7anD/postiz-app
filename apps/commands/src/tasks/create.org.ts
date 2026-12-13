import { Command, Option } from 'nestjs-command';
import { Injectable } from '@nestjs/common';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';

export class OrgNameTakenError extends Error {}

// The login-less service user of an organization: a reserved ".invalid" address
// (never deliverable) with an empty password, which no login can match. The
// (email, provider) unique constraint is a second guard against duplicates.
export const serviceUserEmail = (name: string) => {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `service+${slug || 'org'}@postiz.invalid`;
};

export const createOrganization = async (
  organizationService: Pick<
    OrganizationService,
    'getOrgByName' | 'createOrgAndUser' | 'getOrgById'
  >,
  rawName: string
) => {
  const name = (rawName ?? '').trim();
  if (name.length < 3 || name.length > 128) {
    throw new Error('--name must be 3-128 characters');
  }

  if (await organizationService.getOrgByName(name)) {
    throw new OrgNameTakenError(
      `An organization named "${name}" already exists, nothing was created`
    );
  }

  const created = await organizationService.createOrgAndUser(
    {
      company: name,
      email: serviceUserEmail(name),
      password: '',
      provider: 'LOCAL',
      datafast_visitor_id: '',
    },
    'cli',
    'cli'
  );

  const org = await organizationService.getOrgById(created.id);
  if (!org?.apiKey) {
    throw new Error('The organization was created without an API key');
  }

  return { id: org.id, apiKey: org.apiKey };
};

@Injectable()
export class CreateOrg {
  constructor(private _organizationService: OrganizationService) {}

  @Command({
    command: 'create-org',
    describe:
      'Creates an organization with a login-less service user and an API key. Prints the organization id and the API key once to stdout.',
  })
  async create(
    @Option({
      name: 'name',
      describe: 'Organization name (3-128 characters), must not be taken',
      type: 'string',
      demandOption: true,
    })
    name: string
  ) {
    try {
      const { id, apiKey } = await createOrganization(
        this._organizationService,
        name
      );
      // The only place the key is ever shown: stdout, never logged
      process.stdout.write(`ORG_ID=${id}\nAPI_KEY=${apiKey}\n`);
    } catch (err: any) {
      // Only the message: no stack, and no key can be in it
      process.stderr.write(`create-org failed: ${err?.message}\n`);
      process.exitCode = 1;
    }
    this.exit();
  }

  // The Redis/Temporal connections of the app context keep the process alive
  // after the work is done, so a one-shot command ends it itself.
  exit = () => {
    setImmediate(() => process.exit(process.exitCode ?? 0));
  };
}
