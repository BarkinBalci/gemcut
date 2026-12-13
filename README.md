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

## Prerequisites

- [Node.js](https://nodejs.org/) 22.12 or later, with npm
- [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) with the `aws amplifygen3` commands (tested with 2.43)
- [Docker](https://docs.docker.com/get-docker/), for the local backend. With Docker Desktop on Windows, turn on WSL integration for your distro.
- An AWS account, signed in with `aws login`, using Region `us-east-1`

## Run locally

```bash
npm ci
aws amplifygen3 local run
```

`local run` starts the local backend (Postgres, sign-in and an email catcher), applies `migrations/`, and starts the Next.js dev server.

Uploads go to the `preview` media bucket, so deploy `preview` first (below), then point the app at its bucket:

```bash
bucket=$(aws cloudformation describe-stacks --stack-name gemcut-preview --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)
printf 'BUCKET_NAME=%s\nBUCKET_REGION=us-east-1\n' "$bucket" > .env.local
```

## Deploy

Run these in order, in one shell. Start by naming the environment, `preview` or `production`:

```bash
env=preview
```

1. Create the Amplify app with both environments from `amplify.jsonc`. Once it exists, this stops with `App 'gemcut' already exists` and changes nothing:

   ```bash
   aws amplifygen3 create --name gemcut
   ```

2. Create the media bucket and the environment's role, and read their ARNs from the stack's outputs:

   ```bash
   aws cloudformation deploy --template-file infra/environment.yaml --stack-name gemcut-$env --parameter-overrides EnvName=$env --capabilities CAPABILITY_NAMED_IAM
   bucket_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='BucketArn'].OutputValue" --output text)
   role_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='EnvironmentRoleArn'].OutputValue" --output text)
   ```

3. Run the environment as that role. Full role-permissions mode gives the app the role's permissions, which Nova's async jobs need:

   ```bash
   aws amplifygen3 env edit --app gemcut --env $env --role-arn "$role_arn" --role-permissions-mode full
   ```

4. Connect the bucket and Nova 2 embeddings on Bedrock:

   ```bash
   aws amplifygen3 integration connect s3 --name gemcut_${env}_media --arn "$bucket_arn" --app gemcut --env $env
   aws amplifygen3 integration connect bedrock --name gemcut_${env}_nova --arn arn:aws:bedrock:us-east-1::foundation-model/amazon.nova-2-multimodal-embeddings-v1:0 --app gemcut --env $env
   ```

5. Deploy:

   ```bash
   aws amplifygen3 deploy --env $env
   ```
