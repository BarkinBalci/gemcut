<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/gemcut-logo.svg">
    <img src="public/brand/gemcut-logo-pearl.svg" alt="Gemcut" height="42">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/BarkinBalci/gemcut/actions/workflows/ci.yml"><img src="https://github.com/BarkinBalci/gemcut/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
</p>

Find the moment you want in your own videos, cut it out cleanly, and share it. Built on AWS Amplify Gen 3.

## What it does

- **Upload** a video of up to 10 minutes and 2 GB (MP4, MOV or WebM) by choosing it or dropping it anywhere on the page. No account needed: a signed-out upload belongs to that browser, and moves to your account when you sign in.
- **Search** it by typing what you're looking for, like "the dog jumps into the pool". Gemcut finds the matching moments and marks them on the timeline.
- **Play** from any match. The timeline shows frames from the video and its audio waveform, so you can see where you are.
- **Sign in** with a code sent to your email. Passkeys work in local development, and come to the deployed app with its own domain.

## How it works

- **App:** Next.js 16 with the App Router and TypeScript, hosted on AWS Amplify Gen 3.
- **Database and sign-in:** Amplify Gen 3's managed Postgres, with pgvector for search, and its built-in sign-in.
- **Uploads:** the browser uploads straight to Amazon S3 in parts, through short-lived presigned URLs.
- **Search:** Amazon Nova 2 Multimodal Embeddings on Amazon Bedrock embeds each video's picture and sound in 3-second segments. A search embeds the phrase and finds the closest segments.
- **Previews:** AWS Elemental MediaConvert makes a playback copy that every browser can play, the timeline's frames and a small audio file for the waveform.
- **Infrastructure:** AWS CloudFormation creates the bucket, the MediaConvert queue, the IAM roles and the Amplify integrations. GitHub Actions runs the checks and deploys.

## Getting started

You need:

- [Node.js](https://nodejs.org/) 22.12 or later, with npm
- [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) 2.43 or later, for the `aws amplifygen3` commands
- [Docker](https://docs.docker.com/get-docker/), for the local backend. With Docker Desktop on Windows, turn on WSL integration for your distro.
- An AWS account, signed in with `aws login`, using Region `us-east-1`
- For continuous deployment, the [GitHub CLI](https://cli.github.com/), signed in with `gh auth login` as a repository admin

Start the local backend (Postgres, sign-in and an email catcher), apply `migrations/` and start the dev server on http://localhost:3000:

```bash
npm ci
aws amplifygen3 local run
```

- **Sign-in:** codes arrive in the email catcher at http://localhost:8025. Passkeys work on `localhost`.
- **Uploads and search** use `preview`'s bucket and MediaConvert queue, with your own AWS sign-in. Once `preview` is [deployed](#deploying), write their names into `.env.local` with `npm run local:env`.
- **Checks:** `npm run check` runs the same lint, type-check, build, audit and template checks as CI.
- **Database:** Postgres listens on `localhost:5432` as `amplify_admin`, database `amplify`. `aws amplifygen3 local db token --output text --query data.uri` prints the connection URL for a database client.

## Deploying

There are two environments, `preview` and `production`. Set each one up once by hand; the commands are npm scripts, shown in full in `package.json`:

```bash
npm run app:create              # once: the Amplify app with both environments
export GEMCUT_ENV=preview       # or production
npm run env:stack               # bucket, MediaConvert queue and roles, S3 and Bedrock integrations
npm run env:role                # run the environment as the stack's role, in full mode
npm run env:mediaconvert        # first time only: MediaConvert's custom integration
npm run env:deploy
```

`app:create` stops with `App 'gemcut' already exists` once the app exists, and changes nothing.

## Continuous deployment

GitHub Actions deploys `production` on every push to `main`. **Actions → CD → Run workflow** deploys any branch to `preview`, or `main` to `production` again. It signs in to AWS with GitHub's OIDC token, so no AWS keys are stored in GitHub, and its roles can't change IAM or apply infrastructure changes: you do that yourself.

Once both environments are set up:

1. Create GitHub's OIDC provider and the pipeline's two roles, and give the workflow their ARNs. Add `-- CreateOidcProvider=false` to `cd:stack` if the account already has GitHub's OIDC provider:

   ```bash
   npm run cd:stack
   npm run cd:variables
   ```

2. In the repository's **Settings → Environments**, create `preview-infra` and `production-infra` with yourself as a required reviewer, and limit `production` and `production-infra` to the `main` branch. Add yourself as a reviewer of `production` too if you want to approve every production deploy.

Each run checks the code, then proposes infrastructure changes as a CloudFormation change set for `gemcut-<env>`. If there are any, **Apply infrastructure** waits: open the stack in the CloudFormation console, execute the change set, wait for `UPDATE_COMPLETE`, then approve the job. It then builds the app and deploys it with `aws amplifygen3 deploy --prebuilt`, and the deploy shows up under the repository's **Deployments** with its URL. Runs for the same environment go one at a time.
