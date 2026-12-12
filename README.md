# Gemcut

Find the moment you want in your own videos, cut it out cleanly, and share it. Built on AWS Amplify Gen 3.

Setup and run instructions are on the way. Until then, see `AGENTS.md`.

## Infrastructure

The AWS resources Amplify doesn't create (media buckets and IAM roles) are CloudFormation templates in `infra/`, linked to Amplify by `script/setup`. See the Infrastructure section of `AGENTS.md`.
