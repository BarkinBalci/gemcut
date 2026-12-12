# Gemcut: notes for agents

Gemcut finds the moment you type in your own videos, lets you cut it, and shares the cuts as one video with a link.

## Stack

- **App:** Next.js 16 (App Router) and TypeScript, in `src/`.
- **Platform:** AWS Amplify Gen 3 in `us-east-1`: hosting, the Postgres backend, sign-in (Google, email code, passkey) and the Data API. App settings live in `amplify.jsonc`; the schema lives in `migrations/`.
- **Environments:** `preview` and `production`, set in `amplify.jsonc`.

## Layout

Standard layouts, so read the linked docs instead of a breakdown here:

- Next.js project structure with the `src` folder: https://nextjs.org/docs/app/getting-started/project-structure
- Amplify Gen 3 files: `amplify.jsonc`, `migrations/*.sql` (written by `aws amplifygen3 local init --type fullstack`)
- Agent instructions: https://agents.md (this file; `CLAUDE.md` imports it)
- CloudFormation templates: `infra/`
- Scripts: `script/`, per https://github.com/github/scripts-to-rule-them-all (`script/bootstrap`, `script/setup`)

## Infrastructure

Amplify Gen 3 doesn't create S3 buckets or the roles a custom integration needs, so `infra/` creates them and `script/setup` connects them to Amplify.

- `infra/shared.yaml` (stack `gemcut-shared`, once per account): GitHub's OIDC sign-in to AWS and the release pipeline's deploy role.
- `infra/environment.yaml` (stacks `gemcut-preview` and `gemcut-production`): the environment's media bucket, MediaConvert's service role and the Amplify environment role.
- `script/setup <env>`: creates the Amplify app if it doesn't exist, points the environment at the stack's role in full role-permissions mode, and connects the bucket, Nova embeddings on Bedrock and MediaConvert.

```bash
aws cloudformation deploy --template-file infra/shared.yaml --stack-name gemcut-shared --capabilities CAPABILITY_NAMED_IAM
```

```bash
aws cloudformation deploy --template-file infra/environment.yaml --stack-name gemcut-preview --capabilities CAPABILITY_NAMED_IAM --parameter-overrides EnvName=preview AllowedOrigins=<the environment's https address>
```

```bash
script/setup preview
```

Repeat the last two for `production`. Validate templates with `uvx cfn-lint infra/*.yaml`.

## Commands

- `npm run dev`: the Next.js dev server
- `npm run build`: a production build of the app
- `npm run lint`: ESLint
- `aws amplifygen3 local run`: the local backend (Postgres, sign-in, email catcher) plus the dev server; needs Docker
- `aws amplifygen3 local migration create --description "..."`: a new schema migration

## Rules

- Every schema change is a new file in `migrations/`; never edit one that has been applied. Tables go in `public`, and the same migration grants them, turns on row level security and adds their policies.

## Commits

- Commit messages and PR titles follow [Conventional Commits 1.0](https://www.conventionalcommits.org/en/v1.0.0/).
- Branches are named `type/short-name`, such as `feat/infra-stacks`.
- `main` keeps a linear history: PRs are squash- or rebase-merged, never merged with a merge commit.

## Looking AWS things up

Use the AWS MCP Server's docs tools (`aws-mcp`) and the Agent Toolkit skills instead of memory, for regions, limits, prices and APIs.

Skills: `aws-amplify`, `amazon-bedrock`, `aws-billing-and-cost-management`, `estimating-aws-workload-costs`, `aws-media-services`, `aws-cloudformation`, `aws-iam`, `securing-s3-buckets`, `aws-sdk-js-v3-usage`.

Setup on a new machine:

```bash
aws agent-toolkit add-skill --skill-name <name> --agent claude-code --region us-east-1
```

```bash
claude mcp add-json -s user aws-mcp '{"type":"stdio","command":"uvx","args":["mcp-proxy-for-aws-cli@latest","https://aws-mcp.us-east-1.api.aws/mcp","--skip-auth","--read-only"],"env":{"AWS_CONFIG_FILE":"/dev/null","AWS_SHARED_CREDENTIALS_FILE":"/dev/null","AWS_EC2_METADATA_DISABLED":"true","AWS_REGION":"us-east-1"}}'
```

The `env` settings keep the docs server free of AWS credentials, so it can only read documentation and never touch the account.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
