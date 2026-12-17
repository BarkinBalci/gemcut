# Continuous deployment

GitHub Actions checks every pull request and deploys the two environments, with two workflows in `.github/workflows/`:

- **`ci.yml`** runs the checks, one job each: Lint, Type-check, Build, npm audit, cfn-lint and, on pull requests, Dependency review. They're the npm scripts `npm run check` runs.
- **`cd.yml`** runs on every push to `main`, deploying `production`, and from **Actions → CD → Run workflow**, deploying the branch you pick to `preview`. Runs for the same environment go one at a time.

After the checks, `cd.yml` runs three jobs:

1. **Create change set** compares `infra/environment.yaml` with the stack `gemcut-<env>`. With no difference, the empty change set is deleted and the run goes straight to the deploy.
2. **Confirm change set executed** runs only when there are changes, and waits for you: see [Approving infrastructure changes](#approving-infrastructure-changes).
3. **Deploy app** runs `aws amplifygen3 deploy`. Amplify builds the app with the environment's variables, applies new migrations and starts serving it. Builds count toward the Amplify plan's compute; the free Basic plan has 5 vCPU-hours a month, shared with the app's server code.

## Approving infrastructure changes

The environment stack creates IAM roles, so whoever can apply it can grant any AWS permission. That's why the pipeline never holds IAM rights: it can create a change set but not execute it. You review and execute the change set with your own AWS sign-in, then let the run go on:

1. In the CloudFormation console, open the stack `gemcut-<env>`, then **Change sets**, then the run's change set, named `gemcut-<env>-<run ID>-<attempt>`.
2. Review the changes, choose **Execute change set**, and wait for the stack to reach `UPDATE_COMPLETE`.
3. In the GitHub run, choose **Review deployments**, select `<env>-infra` and approve.

The job then checks that the update finished without rolling back and that no change set is still waiting, and the app deploys. Rejecting the job stops the run before the deploy. Delete any change set you won't execute: the check fails while one is waiting.

## How GitHub signs in to AWS

No AWS keys are stored in GitHub. Each job that needs AWS gets short-lived credentials through GitHub's OIDC provider, for one of two roles from `infra/github.yaml`:

- **The change-set role** creates, reads and deletes change sets on the two environment stacks. It has no `ExecuteChangeSet` and no IAM actions.
- **The deploy role** has only the `aws amplifygen3` actions that Deploy app calls, on `preview` and `production`. It has no IAM actions either.

Both roles trust only your repository's GitHub environments: `preview` and `production`, plus `preview-infra` and `production-infra` for the change-set role. That's why every job that signs in runs in one.

## One-time setup

Continuous deployment needs three things the workflows can't make for themselves:

- **AWS has to trust GitHub:** the stack `gemcut-github`, with GitHub's OIDC provider and the two roles, trusted by your repository alone.
- **The workflows have to know the roles:** their ARNs, in the repository variables `AWS_DEPLOY_ROLE_ARN` and `AWS_CHANGE_SET_ROLE_ARN`.
- **GitHub has to hold the gates:** environments with the approvals and branch rules below.

[Set up both environments](environments.md) first. Then:

1. Create the stack, which needs your repository's OIDC subject from GitHub, then give the workflows the roles' ARNs. If the account already has GitHub's OIDC provider, add `CreateOidcProvider=false` to the parameter overrides:

   ```bash
   github_repo=$(gh api repos/{owner}/{repo}/actions/oidc/customization/sub --jq '.sub_claim_prefix | ltrimstr("repo:")')
   aws cloudformation deploy --template-file infra/github.yaml --stack-name gemcut-github --capabilities CAPABILITY_NAMED_IAM --tags project=gemcut --parameter-overrides GitHubRepo="$github_repo"
   gh variable set AWS_DEPLOY_ROLE_ARN --body "$(aws cloudformation describe-stacks --stack-name gemcut-github --query "Stacks[0].Outputs[?OutputKey=='DeployRoleArn'].OutputValue" --output text)"
   gh variable set AWS_CHANGE_SET_ROLE_ARN --body "$(aws cloudformation describe-stacks --stack-name gemcut-github --query "Stacks[0].Outputs[?OutputKey=='ChangeSetRoleArn'].OutputValue" --output text)"
   ```

2. In the repository's **Settings → Environments**, create:
   - `preview`, with no rules;
   - `production`, limited to the `main` branch, with yourself as a required reviewer if you want to approve every production deploy;
   - `preview-infra`, with yourself as a required reviewer;
   - `production-infra`, with yourself as a required reviewer, limited to the `main` branch.

From then on, every push to `main` deploys `production`.

## Known issue: the runner's AWS CLI

Deploy app uses the AWS CLI in GitHub's Ubuntu image. `aws amplifygen3` needs 2.43.0 or later, and the current image has 2.42.5. Until GitHub ships a newer image, deploy runs fail at the first `aws amplifygen3` command.
