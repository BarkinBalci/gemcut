# Setting up an environment

Creates or updates one Amplify environment, `preview` or `production`, by hand: the Amplify app, the environment's stack and a first deploy. After this, [continuous deployment](continuous-deployment.md) keeps it up to date.

Run these in order, in one shell. Start by naming the environment, `preview` or `production`:

```bash
env=preview
```

1. Create the Amplify app with both environments from `amplify.jsonc`. Once it exists, this stops with `App 'gemcut' already exists` and changes nothing:

   ```bash
   aws amplifygen3 create --name gemcut
   ```

2. Deploy the environment's stack: its media bucket, MediaConvert queue and roles, and the bucket's and Nova's Amplify integrations, connected to the environment:

   ```bash
   aws cloudformation deploy --template-file infra/environment.yaml --stack-name gemcut-$env --parameter-overrides EnvName=$env --capabilities CAPABILITY_NAMED_IAM --tags project=gemcut environment=$env
   ```

3. Run the environment as the stack's role, in full role-permissions mode, which Nova's async jobs and MediaConvert need:

   ```bash
   role_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='EnvironmentRoleArn'].OutputValue" --output text)
   aws amplifygen3 env edit --app gemcut --env $env --role-arn "$role_arn" --role-permissions-mode full
   ```

4. Connect MediaConvert. It has no typed integration, so a custom one hands the app its queue and role; it needs the full mode from step 3. Once it exists, connect it again with `aws amplifygen3 integration connect --name gemcut_${env}_mediaconvert --app gemcut --env $env`:

   ```bash
   queue_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='MediaConvertQueueArn'].OutputValue" --output text)
   mediaconvert_role_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='MediaConvertRoleArn'].OutputValue" --output text)
   aws amplifygen3 integration connect custom --name gemcut_${env}_mediaconvert --arn "$queue_arn" --integ-env-var MEDIACONVERT_QUEUE_ARN="$queue_arn" --integ-env-var MEDIACONVERT_ROLE_ARN="$mediaconvert_role_arn" --app gemcut --env $env
   ```

5. Deploy:

   ```bash
   aws amplifygen3 deploy --env $env
   ```
