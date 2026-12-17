# Gemcut: notes for agents

Gemcut finds the moment you type in your own videos, lets you cut it, and shares the cuts as one video with a link.

## Stack

- **App:** Next.js 16 (App Router) and TypeScript, in `src/`.
- **Platform:** AWS Amplify Gen 3 in `us-east-1`: hosting, the Postgres backend, sign-in (email code, and passkeys locally) and the Data API. App settings live in `amplify.jsonc`; the schema lives in `migrations/`.
- **Environments:** `preview` and `production`, set in `amplify.jsonc`.

## Layout

Standard layouts, so read the linked docs instead of a breakdown here:

- Next.js project structure with the `src` folder: https://nextjs.org/docs/app/getting-started/project-structure
- Amplify Gen 3 files: `amplify.jsonc`, `migrations/*.sql` (written by `aws amplifygen3 local init --type fullstack`)
- Agent instructions: https://agents.md (this file; `CLAUDE.md` imports it)
- Human guides: `README.md` (what it does, how it works, running locally, setting up an environment, CI and deployment) and, for detail it links to, `docs/` (`continuous-deployment.md`: approvals, GitHub's sign-in to AWS, the one-time setup)
- CloudFormation templates: `infra/`

## Infrastructure

Amplify Gen 3 doesn't create S3 buckets, MediaConvert resources or the role Nova's async jobs need, so `infra/` creates them. The environment stack also creates the bucket's `s3` and Nova's `bedrock` Amplify integrations and connects them to the environment (`AWS::AmplifyGen3::IntegrationConfiguration` and `IntegrationConnection`). MediaConvert stays a `custom` integration connected with the CLI (`MEDIACONVERT_QUEUE_ARN`, `MEDIACONVERT_ROLE_ARN`), because a custom integration needs the environment's full mode, which `env edit` sets after the stack has made its role. The README's "Set up an environment" section has the steps.

- `infra/environment.yaml` (stacks `gemcut-preview` and `gemcut-production`): the environment's media bucket (original uploads expire after 7 days, once processing is long done), its MediaConvert queue and the role MediaConvert assumes (reads `uploads/`, writes `media/`), the role the environment runs as, in full role-permissions mode, and the `gemcut_<env>_media` and `gemcut_<env>_nova` integrations.
- `infra/github.yaml` (stack `gemcut-github`, deployed once): GitHub's OIDC provider and the two roles the CD workflow assumes (see Deploys).
- Every environment stack is deployed with `--tags project=gemcut environment=<env>`, which CloudFormation copies onto its resources; MediaConvert jobs carry the same two tags. `gemcut-github` carries `project=gemcut`.
- Validate templates with `npm run lint:infra`.

## Commands

- `npm run dev`: the Next.js dev server
- `npm run build`: a production build of the app
- `npm run lint`: ESLint
- `aws amplifygen3 local run`: the local backend (Postgres, sign-in, email catcher) plus the dev server; needs Docker
- `aws amplifygen3 local migration create --description "..."`: a new schema migration
- `npm run app:create`, then with `GEMCUT_ENV=preview|production`: `npm run env:stack`, `env:role`, `env:mediaconvert`, `env:deploy`: setting up an environment (README, Set up an environment)
- `npm run local:env`: `.env.local` pointing local runs at `preview`'s bucket and MediaConvert queue
- `npm run cd:stack`, `cd:variables`: the pipeline's one-time setup (`docs/continuous-deployment.md`)

## CI

`.github/workflows/ci.yml` runs on pull requests to `main`, on pushes to `main`, and when `cd.yml` calls it (`workflow_call`), one job per check: Lint, Type-check, Build, npm audit, cfn-lint and, on pull requests only, Dependency review. Each job runs the npm script of the same check (`lint`, `typecheck`, `build`, `audit`, `lint:infra`), so CI and local runs use the same commands. Run them all before pushing:

```bash
npm run check
```

- Add a new check as an npm script and its own CI job that runs it, using a standard tool rather than custom logic.
- Pin every action to a full commit SHA with the version in a trailing comment, and keep each workflow's permissions read-only. Only jobs that sign in to AWS add `id-token: write`.

## Deploys

`.github/workflows/cd.yml` runs the CI checks, then calls `deploy.yml` for an environment: `production` on every push to `main`, or the one picked in Run workflow (any branch for `preview`; GitHub lets only `main` deploy `production`), one run per environment at a time. `deploy.yml` takes the environment as its input and runs three jobs: **Create change set** (a CloudFormation change set for `gemcut-<environment>`; an empty one is deleted), **Confirm change set executed** (only when there are changes, in the `<environment>-infra` GitHub environment) and **Deploy app** (a build in the runner, deployed with `aws amplifygen3 deploy --prebuilt --env <environment>`). Only Deploy app is a GitHub deployment; the other two use their environments with `deployment: false`. The README's "Continuous integration and deployment" section explains a run; `docs/continuous-deployment.md` has approvals and the one-time setup.

- The runner signs in through GitHub's OIDC provider to two roles from `infra/github.yaml`, whose ARNs are the repository variables `AWS_DEPLOY_ROLE_ARN` and `AWS_CHANGE_SET_ROLE_ARN`. Neither has IAM actions or `cloudformation:ExecuteChangeSet`: a person executes infrastructure changes in AWS, then approves the `<environment>-infra` GitHub environment.
- The deploy role holds only the `amplifygen3` actions that `backend info`, `var download` and `deploy --prebuilt` call (and `env get` for the URL), for `preview` and `production`. A new Amplify command in the workflow needs its actions added there.
- The build inlines the environment's backend URL and publishable key (`next.config.ts` `env`), read with `aws amplifygen3 backend info`.
- `npm ci` runs before the AWS credentials exist, and the build runs with them removed: dependency code never sees them.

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
