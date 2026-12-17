# Setting up an environment

Creates or updates one Amplify environment, `preview` or `production`, by hand: the Amplify app, the environment's stack and a first deploy. After this, [continuous deployment](continuous-deployment.md) keeps it up to date. The commands are npm scripts; `package.json` shows each one in full.

1. Create the Amplify app with both environments from `amplify.jsonc`. Once it exists, this stops with `App 'gemcut' already exists` and changes nothing:

   ```bash
   npm run app:create
   ```

2. Pick the environment. Every `env:` script below acts on it:

   ```bash
   export GEMCUT_ENV=preview
   ```

3. Deploy the environment's stack: its media bucket, MediaConvert queue and roles, and the bucket's and Nova's Amplify integrations, connected to the environment:

   ```bash
   npm run env:stack
   ```

4. Run the environment as the stack's role, in full role-permissions mode, which Nova's async jobs and MediaConvert need:

   ```bash
   npm run env:role
   ```

5. Connect MediaConvert, the first time only. It has no typed integration, so a custom one hands the app its queue and role, and it needs the full mode from step 4:

   ```bash
   npm run env:mediaconvert
   ```

6. Deploy:

   ```bash
   npm run env:deploy
   ```
