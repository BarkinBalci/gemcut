<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/gemcut-logo.svg">
    <img src="public/brand/gemcut-logo-pearl.svg" alt="Gemcut" height="42">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/BarkinBalci/gemcut/actions/workflows/ci.yml"><img src="https://github.com/BarkinBalci/gemcut/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
</p>

Find the moment you want in your own videos, cut it out cleanly, and share it. Built on AWS Amplify Gen 3.

## Prerequisites

- [Node.js](https://nodejs.org/) 22.12 or later, with npm
- [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) with the `aws amplifygen3` commands (tested with 2.43)
- [Docker](https://docs.docker.com/get-docker/), for the local backend. With Docker Desktop on Windows, turn on WSL integration for your distro.
- An AWS account, signed in with `aws login`, using Region `us-east-1`

## Quick start

```bash
npm ci
aws amplifygen3 local run
```

Then open http://localhost:3000.

## Documentation

- [Local development](docs/local-development.md): the local stack, sign-in codes, uploads and the database.
- [Setting up an environment](docs/environments.md): creating `preview` or `production` by hand.
- [Continuous deployment](docs/continuous-deployment.md): the GitHub Actions pipeline and its one-time setup.
