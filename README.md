<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/gemcut-logo.svg">
    <img src="public/brand/gemcut-logo-pearl.svg" alt="Gemcut" height="42">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/BarkinBalci/gemcut/actions/workflows/ci.yml"><img src="https://github.com/BarkinBalci/gemcut/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
</p>

Find the moment you want in your own videos, cut it out cleanly, and share it. Type what you're looking for, and Gemcut marks where it happens. Built with Next.js on AWS Amplify Gen 3.

**Contents**

- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Prerequisites](#prerequisites)
- [Run it locally](#run-it-locally)
- [Set up an environment](#set-up-an-environment)
- [Continuous integration and deployment](#continuous-integration-and-deployment)
- [Contributing](#contributing)

## What it does

- **Upload** a video of up to 10 minutes and 2 GB (MP4, MOV or WebM) by choosing it or dropping it anywhere on the page. No account needed: a signed-out upload belongs to that browser, and moves to your account when you sign in.
- **Search** it by typing what you're looking for, like "the dog jumps into the pool". Gemcut finds the matching moments and marks them on the timeline.
- **Play** from any match. The timeline shows frames from the video and its audio waveform, so you can see where you are.
- **Sign in** with a code sent to your email. Passkeys work in local development, and come to the deployed app with its own domain.

## How it works

Gemcut is one Next.js 16 app (App Router, TypeScript) hosted on Amplify Gen 3. Its server code calls AWS directly, and the heavy work runs as jobs inside AWS services, so Gemcut has no Lambda functions or background workers of its own.

- **Database and sign-in:** Amplify Gen 3's managed Postgres, with pgvector for search, and its built-in sign-in.
- **Storage:** one Amazon S3 bucket per environment. Original uploads go under `uploads/` and are deleted after 7 days; results go under `nova/` and `media/`.
- **Search:** Amazon Nova 2 Multimodal Embeddings on Amazon Bedrock.
- **Previews:** AWS Elemental MediaConvert.

### Life of a video

1. **Upload.** The browser uploads the file straight to S3 in parts, through short-lived presigned URLs the server signs.
2. **Process.** The server starts two jobs. Nova embeds the video's picture and sound in 3-second segments. MediaConvert makes a playback copy every browser can play, frames for the timeline and a small audio file for the waveform.
3. **Collect.** Amplify Hosting runs nothing on a schedule, so the app checks on the jobs whenever it lists or opens videos. It stores each segment's embedding in Postgres and records the previews; the video is ready once both jobs are done.
4. **Search.** A search embeds the phrase with the same model and finds the closest segments, which the timeline marks.

### Where it runs

There are two environments, `preview` and `production`, both in `us-east-1`. Each one is made of:

- **An Amplify environment** in the app `gemcut`: hosting, Postgres and sign-in, set up in `amplify.jsonc`. Every deploy applies new files in `migrations/`.
- **A CloudFormation stack**, `gemcut-<env>`, from `infra/environment.yaml`: the media bucket, a MediaConvert queue and the role MediaConvert uses, the IAM role the environment runs as, and the Amplify integrations that hand the app its bucket and Nova. Amplify Gen 3 doesn't create buckets, queues or roles, so the stack does.
- **A MediaConvert integration**, connected with the AWS CLI, that hands the app the queue and its role.

The environment runs as the stack's role in Amplify's full role-permissions mode, because Amplify's scoped Bedrock integration can't start Nova's asynchronous jobs. MediaConvert's integration is a custom one, which needs full mode, so it's connected after the stack has made the role rather than in the stack.

A third stack, `gemcut-github` from `infra/github.yaml`, lets GitHub Actions deploy without stored AWS keys: see [Continuous integration and deployment](#continuous-integration-and-deployment).

### Repository layout

- `src/app/`: pages and API routes
- `src/components/`: React components
- `src/lib/server/`: server-only code for the database, S3, Bedrock, MediaConvert and video processing
- `src/lib/client/`: browser code for uploads, API calls and the waveform
- `migrations/`: the Postgres schema, one SQL file per change
- `infra/`: the CloudFormation templates
- `.github/workflows/`: CI and deployment
- `amplify.jsonc`: the Amplify app's environments, sign-in and build
- `package.json`: every command in this README, as an npm script

## Prerequisites

- [Node.js](https://nodejs.org/) 22.12 or later, with npm
- [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) 2.43 or later, the first with the `aws amplifygen3` commands
- [Docker](https://docs.docker.com/get-docker/), for the local backend. With Docker Desktop on Windows, turn on WSL integration for your distro.
- [uv](https://docs.astral.sh/uv/getting-started/installation/), which `npm run check` uses to run cfn-lint
- An AWS account, signed in with `aws login`, using Region `us-east-1`, where Nova 2 Multimodal Embeddings runs
- For continuous deployment: your own copy of the repository (a fork works) and the [GitHub CLI](https://cli.github.com/), signed in with `gh auth login` as a repository admin

## Run it locally

In a clone of the repository:

```bash
npm ci
aws amplifygen3 local run
```

`local run` starts the local backend in Docker (Postgres, sign-in and an email catcher), applies `migrations/`, then runs the dev server on http://localhost:3000.

- **Sign-in:** codes arrive in the email catcher at http://localhost:8025. Passkeys work on `localhost`.
- **Database:** Postgres listens on `localhost:5432` as `amplify_admin`, database `amplify`. `aws amplifygen3 local db token --output text --query data.uri` prints the connection URL for a database client.
- **Uploads and search** need AWS. Locally they use `preview`'s bucket, MediaConvert queue and Nova, with your own AWS sign-in. Once `preview` is [set up](#set-up-an-environment), write the bucket and queue into `.env.local`:

  ```bash
  npm run local:env
  ```

## Set up an environment

You set up each environment once, by hand, starting with `preview`: local uploads use it too. The npm scripts run plain `aws` commands, shown in full in `package.json`.

```bash
npm run app:create          # once, for both environments
export GEMCUT_ENV=preview   # later: production
npm run env:stack
npm run env:role
npm run env:mediaconvert
npm run env:deploy
```

Each step needs the one before it:

1. **`app:create`** creates the Amplify app `gemcut`, with its `preview` and `production` environments. Once the app exists, it stops with `App 'gemcut' already exists` and changes nothing.
2. **`env:stack`** creates or updates the stack `gemcut-$GEMCUT_ENV` with your own sign-in. Its integrations attach to the environment, so the app has to exist first.
3. **`env:role`** makes the environment run as the stack's role, in full role-permissions mode.
4. **`env:mediaconvert`** connects MediaConvert's custom integration, which needs full mode. Run it only the first time.
5. **`env:deploy`** uploads the code. Amplify builds it, applies `migrations/` and prints the environment's URL.

Once [continuous deployment](#continuous-integration-and-deployment) is set up, GitHub Actions deploys instead of `env:deploy`, and changes to `infra/environment.yaml` reach the stack as change sets you execute.

## Continuous integration and deployment

GitHub Actions checks every change and deploys to the two environments, with three workflows in `.github/workflows/`:

- **`ci.yml`** runs the checks, one job each: Lint, Type-check, Build, npm audit, cfn-lint and, on pull requests, Dependency review.
- **`cd.yml`** picks the environment, runs `ci.yml`, then calls `deploy.yml`.
- **`deploy.yml`** deploys one environment in three jobs: Create change set, Confirm change set executed and Deploy app.

### How code reaches each environment

`production` holds what's on `main`. `preview` is for trying a branch in the cloud before it's merged.

- **A pull request to `main`** runs the checks. Nothing is deployed.
- **A push to `main`**, such as a merged pull request, runs the checks, then deploys `production`.
- **Actions → CD → Run workflow** runs the checks, then deploys the branch you pick to `preview`, or `main` to `production` again. Only `main` can deploy `production`: a branch rule on its GitHub environment enforces it.

Runs for the same environment go one at a time: a new run waits for the one in progress.

### What a deploy does

Once the checks pass, `deploy.yml` runs for the environment:

1. **Create change set** compares `infra/environment.yaml` with the stack `gemcut-<env>` and leaves the difference as a CloudFormation change set. With no difference, the empty change set is deleted and the run goes straight to Deploy app.
2. **Confirm change set executed** runs only when there are changes. It waits for you to execute the change set and approve the job: see [Approving infrastructure changes](docs/continuous-deployment.md#approving-infrastructure-changes).
3. **Deploy app** builds the app in the runner, with the environment's backend URL and publishable key built into the browser code, and uploads the build with `aws amplifygen3 deploy --prebuilt`. Amplify applies new migrations and starts serving it. The deploy shows up under the repository's **Deployments**, with the environment's URL.

Infrastructure comes first, so new code never runs before the resources it needs exist.

### Setting it up

Continuous deployment needs a one-time setup: a stack that lets GitHub sign in to AWS without stored keys, two repository variables, and GitHub environments that hold the approvals. [docs/continuous-deployment.md](docs/continuous-deployment.md) walks through it, along with how approvals work and how GitHub signs in to AWS.

## Contributing

- **Checks:** run `npm run check` before you push. It runs the same npm scripts as CI: `lint`, `typecheck`, `build`, `audit` and `lint:infra`.
- **Schema changes:** create a migration with `aws amplifygen3 local migration create --description "..."`, and never edit one that has been applied. Tables go in `public`, and the same migration grants them, turns on row level security and adds their policies. `local run` applies it locally when it next starts, and the next deploy applies it to the environment.
- **Commits:** messages and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/). Branches are named `type/short-name`, such as `feat/infra-stacks`. `main` keeps a linear history: pull requests are squash- or rebase-merged.
- **Coding agents:** [`AGENTS.md`](AGENTS.md) has their notes.

## License

[MIT](LICENSE)
