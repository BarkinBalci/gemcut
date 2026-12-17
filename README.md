<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/gemcut-logo.svg">
  <img alt="Gemcut" src="public/brand/gemcut-logo-pearl.svg" height="42">
</picture>

<p>Find the moment you want in your own videos, cut it out cleanly, and share it.</p>

[![CI](https://github.com/BarkinBalci/gemcut/actions/workflows/ci.yml/badge.svg?event=pull_request)](https://github.com/BarkinBalci/gemcut/actions/workflows/ci.yml) [![CD](https://github.com/BarkinBalci/gemcut/actions/workflows/cd.yml/badge.svg?branch=main)](https://github.com/BarkinBalci/gemcut/actions/workflows/cd.yml) [![Node version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FBarkinBalci%2Fgemcut%2Fmain%2Fpackage.json&query=%24.engines.node&label=node)](package.json) [![License](https://img.shields.io/github/license/BarkinBalci/gemcut)](LICENSE)

</div>

## Features

- Upload a video (up to 10 minutes, 2 GB) without an account; it moves to your account when you sign in
- Type what you're looking for and see the matching moments marked on the timeline
- Play from any match, with frames and the audio waveform on the timeline
- Sign in with a code sent to your email

## How it works

A Next.js app on AWS Amplify Gen 3, with Amplify's Postgres (pgvector) and sign-in. Videos upload straight to Amazon S3. Amazon Nova 2 Multimodal Embeddings on Bedrock indexes each video in 3-second segments for search, and AWS Elemental MediaConvert makes the playback copy, frames and waveform audio. CloudFormation holds the infrastructure in `infra/`.

## Quickstart

You need Node.js 22.12+, the AWS CLI 2.43+ signed in to `us-east-1`, Docker, and [uv](https://docs.astral.sh/uv/) for the checks.

```bash
npm ci
aws amplifygen3 local run
```

The app runs on http://localhost:3000 and sign-in codes arrive at http://localhost:8025. Uploads and search use AWS: see [local development](docs/local-development.md).

## Deploying

There are two environments, `preview` and `production`. Each is [set up once by hand](docs/environments.md). After that, GitHub Actions deploys `production` on every push to `main`, and a branch to `preview` from **Run workflow**. Infrastructure changes arrive as a CloudFormation change set that you execute in AWS: see [continuous deployment](docs/continuous-deployment.md).

## Contributing

Run `npm run check` before you push; CI runs the same checks. Schema changes are new files in `migrations/`. Commits follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), and `main` keeps a linear history.

## License

[MIT](LICENSE)
