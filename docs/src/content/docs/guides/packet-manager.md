---
title: Package Management
description: Learn how to manage dependencies, share libraries, and configure path aliases using Fleur's built-in package manager.
---

Fleur includes a lightweight, zero-configuration package manager designed to help you share code and manage external libraries effortlessly. It relies directly on Git repositories, meaning you don't need to register with a central registry or deal with complex version resolution algorithms.

---

## 1. Project Initialization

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
    "@" : "./src"
  }
}
```

The `entry` field defines the file executed by `fleur run` when no file path is given.

---

## 2. Adding Dependencies

While you can manually edit `fleur.json`, Fleur provides a convenient `add` command that automates the entire process in a single step.

To add a new dependency, run the `add` command followed by the Git repository URL:

```bash
fleur pkg add https://github.com/username/my-package.git
```

This single command will automatically:
1. Clone the repository into your `.fleur_deps/` folder.
2. Read the `fleur.json` inside that repository to find the official package name.
3. Rename the local folder to match the official package name.
4. Add the dependency to your local `fleur.json` file.

### Fallback Behavior

:::note[Missing Configuration]
What happens if the repository doesn't have a `fleur.json` file?
:::

If you add a standard GitHub repository that hasn't been configured for Fleur, the package manager will gracefully fall back to using the **repository's URL name**. It will print a warning, but the installation will still succeed.

```bash
$ fleur pkg add https://github.com/someone/random-scripts.git

Warning: Repository does not have a fleur.json. Falling back to URL name 'random-scripts'.
Successfully added 'random-scripts' to fleur.json
```

---

## 3. Installing Dependencies

Once your `fleur.json` is configured (or if you've just cloned a project), run the install command:

```bash
fleur pkg install
```

This command will:
1. Read your `fleur.json` file.
2. Create a hidden `.fleur_deps/` directory in your project root (if it doesn't exist).
3. Clone each dependency into its own folder inside `.fleur_deps/`.
4. Skip downloading if a dependency is already installed.

---

## 4. Importing Packages & Path Aliases

### Standard Imports
By default, you import packages using standard relative paths pointing to the library's entry file:

```flr
// Import specific components from the cloned repository
import [Button, Card] in ".fleur_deps/fleur-ui/src/components.flr";
```

### Path Aliases (Recommended)
To avoid deep, messy relative paths, you can define **path aliases** in your `fleur.json`. This creates clean, shortcut imports for both your local source code and installed dependencies.

```json
{
  "name": "my-project",
  "version": "1.0.0",
  "dependencies": {
    "fleur-ui": "https://github.com/username/fleur-ui.git"
  },
  "aliases": {
    "@utils": "./src/utils",
    "@ui": ".fleur_deps/fleur-ui/src"
  }
}
```

Once configured, you can use these aliases directly in your code:

```flr
// Clean, readable imports using aliases
import [Logger] in "@utils/logger.flr";
import [Button] in "@ui/components.flr";
```

:::tip[How Aliases Work]
- Fleur searches upward from the script (or current directory) for the nearest `fleur.json`, so scripts inside `src/` still find the project config when run from anywhere.
- Alias targets are resolved from the project root (where `fleur.json` is located), not from the directory of the current file.
- If multiple aliases match, the longest (most specific) match is used.
- Aliases propagate to imported modules, making them highly effective for large projects.
  :::

Aliases also work outside `import` statements anywhere Fleur resolves a path, including the CLI and standard library path functions:

```flr
// CLI
// fleur run @/main.flr
// fleur check @/main.flr

// File, directory, working directory, and FFI paths
const text = file::read("@data/config.txt");
dir::make("@data/cache");
os::change_cwd("@data");
const lib = ffi::open("@native/helper.dll", {});
```

---

## 5. Version Management

Running the `version` command followed by `major`, `minor`, or `patch` allows you to quickly bump the `version` property of your `fleur.json` according to [Semantic Versioning](https://semver.org/).

```bash
fleur pkg version patch   # 1.0.0 -> 1.0.1
fleur pkg version minor   # 1.0.1 -> 1.1.0
fleur pkg version major   # 1.1.0 -> 2.0.0
```

---

## 6. Best Practices

### Ignore Dependencies in Git
You should **never** commit the `.fleur_deps/` folder to your version control. It can be easily regenerated by anyone who clones your project.

Add this line to your `.gitignore` file:
```text
.fleur_deps/
```

### Pinning to Specific Commits or Branches
To ensure your project doesn't break when a library updates, you can point to a specific branch, tag, or commit hash in your `fleur.json`:

```json
{
  "dependencies": {
    "fleur-math": "https://github.com/WooperLUA/fleur-math.git#v1.2.0"
  }
}
```

### Creating Your Own Library
If you want to make your code installable by others, simply create a `fleur.json` at the root of your GitHub repository:

```json
{
  "name": "my-awesome-lib",
  "version": "1.0.0",
  "description": "A useful library for Fleur.",
  "dependencies": {}
}
```
Users can then add your repository URL to their project and install it with a single command.