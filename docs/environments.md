# Setting up an environment

Creates or updates one Amplify environment, `preview` or `production`, by hand: its stack, the Amplify app, its integrations and a first deploy. After this, [continuous deployment](continuous-deployment.md) keeps it up to date.

Run these in order, in one shell. Start by naming the environment, `preview` or `production`:

```bash
env=preview
```

1. Create the Amplify app with both environments from `amplify.jsonc`. Once it exists, this stops with `App 'gemcut' already exists` and changes nothing:

   ```bash
   aws amplifygen3 create --name gemcut
   ```

2. Create the media bucket, the MediaConvert queue and the role MediaConvert assumes, and the environment's role, and read their ARNs from the stack's outputs:

   ```bash
   aws cloudformation deploy --template-file infra/environment.yaml --stack-name gemcut-$env --parameter-overrides EnvName=$env --capabilities CAPABILITY_NAMED_IAM --tags project=gemcut environment=$env
   bucket_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='BucketArn'].OutputValue" --output text)
   role_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='EnvironmentRoleArn'].OutputValue" --output text)
   queue_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='MediaConvertQueueArn'].OutputValue" --output text)
   mediaconvert_role_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='MediaConvertRoleArn'].OutputValue" --output text)
   ```

3. Run the environment as that role. Full role-permissions mode gives the app the role's permissions, which Nova's async jobs and MediaConvert need:

   ```bash
   aws amplifygen3 env edit --app gemcut --env $env --role-arn "$role_arn" --role-permissions-mode full
   ```

4. Connect the bucket, Nova 2 embeddings on Bedrock, and MediaConvert. MediaConvert has no typed integration, so a custom one hands the app its queue and role. It passes variables, so running it a second time stops with `already exists`; `aws amplifygen3 integration connect --name gemcut_${env}_mediaconvert --app gemcut --env $env` connects the one that exists:

   ```bash
   aws amplifygen3 integration connect s3 --name gemcut_${env}_media --arn "$bucket_arn" --app gemcut --env $env
   aws amplifygen3 integration connect bedrock --name gemcut_${env}_nova --arn arn:aws:bedrock:us-east-1::foundation-model/amazon.nova-2-multimodal-embeddings-v1:0 --app gemcut --env $env
   aws amplifygen3 integration connect custom --name gemcut_${env}_mediaconvert --arn "$queue_arn" --integ-env-var MEDIACONVERT_QUEUE_ARN="$queue_arn" --integ-env-var MEDIACONVERT_ROLE_ARN="$mediaconvert_role_arn" --app gemcut --env $env
   ```

5. Deploy:

   ```bash
   aws amplifygen3 deploy --env $env
   ```
