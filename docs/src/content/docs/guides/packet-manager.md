---
title: Package Management
description: Overview of Fleur's built-in Git-based package manager.
---

Fleur includes a lightweight, zero-configuration package manager designed to help you share code and manage external libraries effortlessly. It relies directly on Git repositories, meaning you don't need to register with a central registry or deal with complex version resolution algorithms.

## Quick Start

Initialize a project and add a dependency:

```bash
fleur pkg init
fleur pkg add https://github.com/username/my-package.git
```

## Guides

- [Project Setup](./project-setup/): Initialize a project and configure `fleur.json`.
- [Dependencies](./dependencies/): Add, install, and pin dependencies.
- [Imports & Aliases](./aliases/): Import installed packages and configure path aliases.
- [Versioning & Publishing](./versioning/): Bump versions and share your own library.
