# Setting up an environment

Each environment, `preview` and `production`, is set up once by hand, `preview` first: local uploads use it too. The README's [Set up an environment](../README.md#set-up-an-environment) explains what each step is for. Run these in order, in one shell, with your AWS sign-in:

1. Create the Amplify app `gemcut` with both environments from `amplify.jsonc`. Once the app exists, this stops with `App 'gemcut' already exists` and changes nothing:

   ```bash
   aws amplifygen3 create --name gemcut
   ```

2. Name the environment:

   ```bash
   env=preview
   ```

3. Deploy the environment's stack, `gemcut-$env`: the media bucket, the MediaConvert queue and roles, and the bucket's and Nova's Amplify integrations:

   ```bash
   aws cloudformation deploy --template-file infra/environment.yaml --stack-name gemcut-$env --parameter-overrides EnvName=$env --capabilities CAPABILITY_NAMED_IAM --tags project=gemcut environment=$env
   ```

4. Run the environment as the stack's role, in full role-permissions mode:

   ```bash
   aws amplifygen3 env edit --app gemcut --env $env --role-permissions-mode full --role-arn "$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='EnvironmentRoleArn'].OutputValue" --output text)"
   ```

5. Connect MediaConvert's custom integration. It needs the full mode from step 4:

   ```bash
   queue_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='MediaConvertQueueArn'].OutputValue" --output text)
   role_arn=$(aws cloudformation describe-stacks --stack-name gemcut-$env --query "Stacks[0].Outputs[?OutputKey=='MediaConvertRoleArn'].OutputValue" --output text)
   aws amplifygen3 integration connect custom --app gemcut --env $env --name gemcut_${env}_mediaconvert --arn "$queue_arn" --integ-env-var MEDIACONVERT_QUEUE_ARN="$queue_arn" --integ-env-var MEDIACONVERT_ROLE_ARN="$role_arn"
   ```

6. Deploy. Amplify builds the app, applies `migrations/` and prints the environment's URL:

   ```bash
   aws amplifygen3 deploy --env $env
   ```

Then repeat from step 2 with `env=production`.
