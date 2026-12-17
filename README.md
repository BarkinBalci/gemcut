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

Then start the local backend and the dev server, and open http://localhost:3000:

```bash
npm ci
aws amplifygen3 local run
```

Sign-in works locally out of the box. Uploads and search use a deployed environment's bucket and AWS services: [Local development](docs/local-development.md) shows how to point the app at them.

## Deploying

There are two environments, `preview` and `production`. Each one is [set up once by hand](docs/environments.md). After that, [GitHub Actions](docs/continuous-deployment.md) deploys `production` on every push to `main`, and any branch to `preview` when you start it. Changes to the infrastructure wait for you: the pipeline proposes them as a CloudFormation change set, and you apply it in AWS before the app deploys.
