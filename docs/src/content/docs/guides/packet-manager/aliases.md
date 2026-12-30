---
title: Imports & Aliases
description: Importing installed packages and configuring path aliases in fleur.json.
---

## Standard Imports

By default, you import packages using standard relative paths pointing to the library's entry file:

```flr
// Import specific components from the cloned repository
import [Button, Card] in ".fleur_deps/fleur-ui/src/components.flr";
```

## Path Aliases (Recommended)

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

## Aliases Outside Imports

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
