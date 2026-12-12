<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/gemcut-logo.svg">
  <img src="public/brand/gemcut-logo-pearl.svg" alt="Gemcut" height="42">
</picture>

Find the moment you want in your own videos, cut it out cleanly, and share it. Built on AWS Amplify Gen 3.

## Prerequisites

- [Node.js](https://nodejs.org/) 22.12 or later, with npm
- [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) with the `aws amplifygen3` commands (tested with 2.43)
- [Docker](https://docs.docker.com/get-docker/), for the local backend
- An AWS account, signed in with `aws login`, using Region `us-east-1`
- Optional: [uv](https://docs.astral.sh/uv/), to lint the CloudFormation templates with `uvx cfn-lint infra/*.yaml`

## Run locally

```bash
npm ci
aws amplifygen3 local run
```

`local run` starts the local backend (Postgres, sign-in and an email catcher) and the Next.js dev server.

## Infrastructure

Amplify Gen 3 doesn't create S3 buckets or the IAM roles a custom integration needs, so the templates in `infra/` create them, and the Amplify commands below connect them. Run these once per AWS account, then once per environment (`preview`, then `production`).

### 1. Shared stack, once per account

GitHub's OIDC provider and the release pipeline's deploy role. If the account already has an OIDC provider for `token.actions.githubusercontent.com`, add `--parameter-overrides CreateOidcProvider=false`.

```bash
aws cloudformation deploy --template-file infra/shared.yaml --stack-name gemcut-shared --capabilities CAPABILITY_NAMED_IAM
```

### 2. Environment stack

The environment's media bucket, MediaConvert's service role and the Amplify environment role. `AllowedOrigins` is the environment's address, for browser uploads; leave it out on the first deploy and add it once the app has a URL.

```bash
aws cloudformation deploy --template-file infra/environment.yaml --stack-name gemcut-<env> --capabilities CAPABILITY_NAMED_IAM --parameter-overrides EnvName=<env> AllowedOrigins=<https address>
```

The next steps use the stack's outputs (`BucketArn`, `EnvironmentRoleArn`, `MediaConvertRoleArn`):

```bash
aws cloudformation describe-stacks --stack-name gemcut-<env> --query "Stacks[0].Outputs" --output table
```

### 3. Amplify app, first time only

`create` reads `amplify.jsonc` and creates the app with its `preview` and `production` environments.

```bash
aws amplifygen3 create --name gemcut
```

### 4. Environment role

Runs the environment as the stack's role, in full role-permissions mode, which the MediaConvert integration needs.

```bash
aws amplifygen3 env edit --app gemcut --env <env> --role-arn <EnvironmentRoleArn> --role-permissions-mode full
```

### 5. Integrations

The media bucket, Nova 2 embeddings on Bedrock, and MediaConvert's Default queue:

```bash
aws amplifygen3 integration connect s3 --name gemcut_<env>_media --arn <BucketArn> --app gemcut --env <env>
aws amplifygen3 integration connect bedrock --name gemcut_<env>_nova --arn arn:aws:bedrock:us-east-1::foundation-model/amazon.nova-2-multimodal-embeddings-v1:0 --app gemcut --env <env>
aws amplifygen3 integration connect custom --name gemcut_<env>_transcode --arn arn:aws:mediaconvert:us-east-1:<account id>:queues/Default --integ-env-var MEDIACONVERT_ROLE_ARN=<MediaConvertRoleArn> --integ-env-var MEDIACONVERT_QUEUE_ARN=arn:aws:mediaconvert:us-east-1:<account id>:queues/Default --app gemcut --env <env>
```

Check what the environment runs as:

```bash
aws amplifygen3 env get --app gemcut --env <env>
```
