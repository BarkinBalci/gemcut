# Continuous deployment

GitHub Actions deploys `production` on every push to `main`. **Actions → CD → Run workflow** deploys any branch to `preview`, to try a change before merging, or `main` to `production` again. It signs in to AWS with GitHub's OIDC token, so no AWS keys are stored in GitHub. Its two roles can't change IAM or execute a CloudFormation change set: you apply infrastructure changes yourself.

## Before you start

- The [README's prerequisites](../README.md#getting-started), and the [GitHub CLI](https://cli.github.com/), signed in with `gh auth login` as a repository admin.
- [Both environments set up](environments.md) once by hand, with `GEMCUT_ENV=preview` and `GEMCUT_ENV=production`.

## One-time setup

1. Create GitHub's OIDC provider and the two roles (stack `gemcut-github`). If the account already has GitHub's OIDC provider, run `npm run cd:stack -- CreateOidcProvider=false` instead:

   ```bash
   npm run cd:stack
   ```

2. Give the workflow the roles' ARNs as the repository variables `AWS_DEPLOY_ROLE_ARN` and `AWS_CHANGE_SET_ROLE_ARN`:

   ```bash
   npm run cd:variables
   ```

3. In the repository's **Settings → Environments**:
   - create `preview-infra` and `production-infra`, each with yourself as a required reviewer;
   - limit `production` and `production-infra` to the `main` branch under **Deployment branches and tags**;
   - to approve every production deploy as well, add yourself as a required reviewer of `production`.

   `preview` and `production` are created by their first runs.

## What a run does

For the environment it deploys, each run:

1. Runs the CI checks.
2. Creates a change set for `gemcut-<env>` from `infra/environment.yaml`, with the same parameters and tags as `npm run env:stack`. If nothing changed, it deletes the change set and goes on to deploy.
3. If something changed, **Apply infrastructure** waits for your approval. Signed in to AWS, open the `gemcut-<env>` stack in the CloudFormation console, review the waiting change set under **Change sets**, choose **Execute change set**, and wait for `UPDATE_COMPLETE`. Then approve the job: it checks that no change set is still waiting and that the stack updated without a rollback, and fails otherwise. To stop the run instead, reject the job and delete the change set.
4. Builds the app with the environment's variables and backend address, deploys it with `aws amplifygen3 deploy --prebuilt --env <env>`, and records the deployment, with the environment's URL, under the repository's **Deployments**.

Runs for the same environment go one at a time. A push made while a run is waiting queues behind it, and a newer push replaces a run that is still queued.
