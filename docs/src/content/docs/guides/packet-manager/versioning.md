---
title: Versioning & Publishing
description: Managing package versions and publishing Fleur libraries.
---

## Version Management

Running the `version` command followed by `major`, `minor`, or `patch` allows you to quickly bump the `version` property of your `fleur.json` according to [Semantic Versioning](https://semver.org/).

```bash
fleur pkg version patch   # 1.0.0 -> 1.0.1
fleur pkg version minor   # 1.0.1 -> 1.1.0
fleur pkg version major   # 1.1.0 -> 2.0.0
```

## Creating Your Own Library

If you want to make your code installable by others, create a `fleur.json` at the root of your GitHub repository:

```json
{
  "name": "my-awesome-lib",
  "version": "1.0.0",
  "description": "A useful library for Fleur.",
  "dependencies": {}
}
```

You can also run `fleur pkg init` in a new repository to generate the configuration and starter files. Use `index.flr` to re-export public declarations from a single entry file.

Users can then add your repository URL to their project and install it with a single command.
