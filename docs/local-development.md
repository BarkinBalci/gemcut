# Local development

The README's [Run it locally](../README.md#run-it-locally) starts the app. Uploads and search need AWS: locally they use `preview`'s bucket, MediaConvert queue and Nova, with your own AWS sign-in, which needs permission to pass the MediaConvert role.

Once `preview` is [set up](environments.md), write its bucket and queue into `.env.local`:

```bash
printf 'BUCKET_NAME=%s\nBUCKET_REGION=us-east-1\nMEDIACONVERT_QUEUE_ARN=%s\nMEDIACONVERT_ROLE_ARN=%s\n' \
  "$(aws cloudformation describe-stacks --stack-name gemcut-preview --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)" \
  "$(aws cloudformation describe-stacks --stack-name gemcut-preview --query "Stacks[0].Outputs[?OutputKey=='MediaConvertQueueArn'].OutputValue" --output text)" \
  "$(aws cloudformation describe-stacks --stack-name gemcut-preview --query "Stacks[0].Outputs[?OutputKey=='MediaConvertRoleArn'].OutputValue" --output text)" > .env.local
```
