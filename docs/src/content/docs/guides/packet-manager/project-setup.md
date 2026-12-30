---
title: Project Setup
description: Initialize a Fleur project and configure fleur.json.
---

## Project Initialization

To start using packages in your project, initialize a configuration file in your project's root directory:

```bash
fleur pkg init
```

This generates a `fleur.json` file with a default configuration:

```json
{
  "name": "my-fleur-project",
  "description": "an awesome fleur project.",
  "version": "1.0.0",
  "entry": "src/main.flr",
  "dependencies": {},
  "aliases": {
    "@": "./src"
  }
}
```

The `entry` field defines the file executed by `fleur start`.

The command also creates the following files if they do not already exist:

- `src/main.flr`: a starter script containing `io::print("Hello, fleur !");`.
- `index.flr`: a placeholder for libraries to re-export public declarations in one place.

## Configuration Fields

| Field          | Description                                                                 |
|:---------------|:----------------------------------------------------------------------------|
| `name`         | The package name. Used when other projects add your repository as a dependency. |
| `description`  | A short description of the project.                                         |
| `version`      | The project version, managed with `fleur pkg version`.                      |
| `entry`        | The `.flr` file executed by `fleur start`.                                  |
| `dependencies` | Git repository URLs keyed by package name.                                  |
| `aliases`      | Path aliases resolved from the project root.                                |
