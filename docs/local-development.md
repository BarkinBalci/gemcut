# Local development

The [README's prerequisites](../README.md#getting-started) cover everything here.

## Start

```bash
npm ci
aws amplifygen3 local run
```

`local run` starts the local backend (Postgres, sign-in and an email catcher), applies `migrations/`, and starts the Next.js dev server on http://localhost:3000.

## Sign-in

Sign-in codes arrive in the email catcher at http://localhost:8025. Passkeys work locally, on `localhost` only.

## Uploads

Uploads go to the `preview` media bucket and its MediaConvert queue, so [deploy `preview`](environments.md) first, then point the app at them. Your own AWS sign-in starts the jobs, so it needs permission to pass the MediaConvert role:

```bash
bucket=$(aws cloudformation describe-stacks --stack-name gemcut-preview --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)
queue_arn=$(aws cloudformation describe-stacks --stack-name gemcut-preview --query "Stacks[0].Outputs[?OutputKey=='MediaConvertQueueArn'].OutputValue" --output text)
mediaconvert_role_arn=$(aws cloudformation describe-stacks --stack-name gemcut-preview --query "Stacks[0].Outputs[?OutputKey=='MediaConvertRoleArn'].OutputValue" --output text)
printf 'BUCKET_NAME=%s\nBUCKET_REGION=us-east-1\nMEDIACONVERT_QUEUE_ARN=%s\nMEDIACONVERT_ROLE_ARN=%s\n' "$bucket" "$queue_arn" "$mediaconvert_role_arn" > .env.local
```

## Database

The local Postgres listens on `localhost:5432` as `amplify_admin`, database `amplify`, with the password in `.secrets/db_password`. This prints its connection URL for a database client:

```bash
aws amplifygen3 local db token --output text --query data.uri
```
