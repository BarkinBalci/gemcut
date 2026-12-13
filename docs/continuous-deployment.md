# Continuous deployment

GitHub Actions deploys `production` on every push to `main`. **Actions → CD → Run workflow** deploys any branch to `preview`, to try a change before merging, or `main` to `production` again. It signs in to AWS with GitHub's OIDC token, so no AWS keys are stored in GitHub. Its two roles can't change IAM or execute a CloudFormation change set: you apply infrastructure changes yourself.

## Before you start

- The [README's prerequisites](../README.md#prerequisites), and the [GitHub CLI](https://cli.github.com/), signed in with `gh auth login` as a repository admin.
- [Both environments set up](environments.md) once by hand, with `env=preview` and `env=production`.

## One-time setup

Run these in order, in one shell, from this repository:

1. Create GitHub's OIDC provider and the two roles. `GitHubRepo` is the repository as GitHub's OIDC tokens name it, with the owner's and repository's IDs. If the account already has GitHub's OIDC provider, add `CreateOidcProvider=false` to the overrides:

   ```bash
   github_repo=$(gh api repos/{owner}/{repo}/actions/oidc/customization/sub --jq '.sub_claim_prefix | ltrimstr("repo:")')
   aws cloudformation deploy --template-file infra/github.yaml --stack-name gemcut-github --parameter-overrides GitHubRepo="$github_repo" --capabilities CAPABILITY_NAMED_IAM --tags project=gemcut
   ```

2. Give the workflow the roles' ARNs as repository variables:

   ```bash
   gh variable set AWS_DEPLOY_ROLE_ARN --body "$(aws cloudformation describe-stacks --stack-name gemcut-github --query "Stacks[0].Outputs[?OutputKey=='DeployRoleArn'].OutputValue" --output text)"
   gh variable set AWS_CHANGE_SET_ROLE_ARN --body "$(aws cloudformation describe-stacks --stack-name gemcut-github --query "Stacks[0].Outputs[?OutputKey=='ChangeSetRoleArn'].OutputValue" --output text)"
   ```

3. Create the GitHub environments that hold infrastructure changes for your approval, and let only `main` deploy production (or use **Settings → Environments**). `preview` and `production` themselves are created by their first runs:

   ```bash
   me=$(gh api user --jq .id)
   gh api --method PUT repos/{owner}/{repo}/environments/preview-infra --input - <<JSON
   {"reviewers": [{"type": "User", "id": $me}]}
   JSON
   gh api --method PUT repos/{owner}/{repo}/environments/production-infra --input - <<JSON
   {"reviewers": [{"type": "User", "id": $me}], "deployment_branch_policy": {"protected_branches": false, "custom_branch_policies": true}}
   JSON
   gh api --method PUT repos/{owner}/{repo}/environments/production --input - <<JSON
   {"deployment_branch_policy": {"protected_branches": false, "custom_branch_policies": true}}
   JSON
   gh api --method POST repos/{owner}/{repo}/environments/production/deployment-branch-policies -f name=main -f type=branch
   gh api --method POST repos/{owner}/{repo}/environments/production-infra/deployment-branch-policies -f name=main -f type=branch
   ```

   To approve every production deploy as well, add yourself as a required reviewer of `production` in **Settings → Environments**.

## What a run does

For the environment it deploys, each run:

1. Runs the CI checks.
2. Creates a change set for `gemcut-<env>` from `infra/environment.yaml`, with the parameters and tags of [step 2 of setting up an environment](environments.md). If nothing changed, it deletes the change set and goes on to deploy.
3. If something changed, the run's summary names the change set and lists its changes, and **Apply infrastructure** waits for your approval. Open the stack from the summary's link signed in to AWS, review the change set under **Change sets**, choose **Execute change set**, and wait for `UPDATE_COMPLETE`. Then approve the job: it checks that no change set is still waiting and that the stack updated without a rollback, and fails otherwise. To stop the run instead, reject the job and delete the change set.
4. Builds the app with the environment's variables and backend address, deploys it with `aws amplifygen3 deploy --prebuilt --env <env>`, and records the deployment, with the environment's URL, under the repository's **Deployments**.

Runs for the same environment go one at a time. A push made while a run is waiting queues behind it, and a newer push replaces a run that is still queued.
