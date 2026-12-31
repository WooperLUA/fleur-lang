---
title: Getting Started
description: Learn how to install and run fleur.
---

fleur is a minimalistic scripting language designed for simplicity and educational purposes. It is built on top of the Bun runtime.

## Installation

### Building from Source

To build fleur, you need [Bun](https://bun.sh/) and Git installed on your system.

1. Clone the repository:

   ```bash
   git clone https://github.com/WooperLUA/fleur-lang
   cd fleur-lang
   ```

2. Install dependencies:

   ```bash
   bun install
   ```

3. Build fleur for your platform. The available scripts are `build-windows-x64`, `build-windows-arm64`, `build-linux-x64`, `build-linux-arm64`, `build-darwin-x64`, and `build-darwin-arm64`:

   ```bash
   bun run build-linux-x64
   ```

4. The compiled binary is written to the `./out` directory. You can optionally add that directory to your `PATH` to run `fleur` from anywhere.

### Prebuilt Binaries

Prebuilt binaries are also available on the [Releases](https://github.com/WooperLUA/fleur-lang/releases) page. Download the binary for your platform and optionally add it to your `PATH`. Bun is not required to use a prebuilt binary.

## Quick Start

Create a file named `hello.flr`:

```flr
func greet(name)
{
    return "Hello, " + name + "!";
}

const message = greet("fleur");
io::print(message);
```

Run it with:

```bash
fleur run hello.flr
```

You should see:

```text
Hello, fleur!
```

## Usage

All fleur commands follow the pattern `fleur <command> [arguments]`. Run `fleur help` to list the available commands.

### Running a Script

To execute a `.flr` file:

```bash
fleur run path/to/your/file.flr
```

### Building an Executable

To package a project with the Fleur runtime into a standalone executable, run `fleur build` from a project containing a `fleur.json` with an `entry`:

```bash
fleur build
```

The executable is written to `./out` and named after the project's `name` field in `fleur.json` (`out/<name>.exe` on Windows and `out/<name>` on other platforms). The `entry` field determines which file is embedded and run. Use `--output` to choose a different output path, and `--optimize` to apply AST optimisations to the embedded entry:

```bash
fleur build --output dist/my-app --optimize
```

The executable contains the Fleur runtime and the entry script source, so it can be run without Bun or the original `.flr` file. Script arguments work as usual:

```bash
./my-app arg1 arg2
```

Imports are resolved relative to the executable's directory, so any modules used by the script should be placed next to the executable. Runtime errors still report the original script source and file name.

### Starting a Project

To run the `entry` configured in the nearest `fleur.json`:

```bash
fleur start
```

The project's `fleur.json` must define an `entry`. This works from any directory inside the project. `fleur start` accepts the same flags and script arguments as `fleur run`.

#### Script Arguments

You can pass arguments to your script. They are available as an array of strings in `io.args` (see [io](/fleur-lang/guides/stdlib/io/)):

```bash
fleur run path/to/your/file.flr arg1 arg2
```

```flr
io::print(io.args);
```

#### Optimization

Use the `--optimize` flag to apply AST optimisations before running the script (around 15% performance gain):

```bash
fleur run path/to/your/file.flr --optimize
```

#### Tokens

Use the `--tokens` flag to show the program's tokens:

```bash
fleur run path/to/your/file.flr --tokens
```

#### AST

Use the `--ast` flag to show the program's AST:

```bash
fleur run path/to/your/file.flr --ast
```

#### Watch

Use the `--watch` flag to re-run your script automatically whenever the main file, an imported module, or the project's `fleur.json` changes:

```bash
fleur run path/to/your/file.flr --watch
fleur start --watch
```

If a run fails with an error, the watcher stays active so you can fix the file and save it to trigger another run. Watch mode works with the other flags, including `--optimize` and `--silent`.

#### Silent

Use the `--silent` flag to suppress CLI informational messages, such as the notice printed when a `fleur.json` is detected and loaded, or watch-mode rerun notices. This is useful in CI or when your program's output is consumed by another tool:

```bash
fleur run path/to/your/file.flr --silent
fleur start --silent
```

### Checking a Script

To lex and parse a `.flr` file for errors without executing it:

```bash
fleur check path/to/your/file.flr
```

Use `--json` for machine-readable output, and `--stdin` to check source supplied on standard input while still resolving imports relative to the given file path:

```bash
fleur check path/to/your/file.flr --stdin --json
```

### Packages

fleur includes a Git-based package manager. Initialize it in your project directory, then add dependencies:

```bash
fleur pkg init
fleur pkg add https://github.com/username/my-package.git
```

See the [Packet Manager](/fleur-lang/guides/packet-manager/) guide for the full workflow, including `fleur.json` aliases.

### Interactive REPL

fleur comes with an interactive REPL (Read-Eval-Print Loop):

```bash
fleur repl
```

Type `exit` or press Ctrl+C to quit. Expressions and declarations entered at the prompt must end with a semicolon:

```text
[fleur] > 1 + 1;
2
```

#### Preloading a File

You can preload a file into the REPL session. The file is executed before the first prompt appears, so its functions, constants and other definitions are available in the session:

```bash
fleur repl path/to/your/file.flr
```

Imports are resolved relative to the loaded file, and aliases from a nearby `fleur.json` are applied. If the file fails to run, the error is printed and the REPL still starts, so you can inspect the session or keep working.

The loaded file is watched for changes. Saving it automatically re-runs it and resets the REPL session to the new definitions. If the edited file has an error, the error is reported and the previous session stays active.

## Editor Support

### Zed

The [Fleur language support extension for Zed](https://github.com/WooperLUA/fleur-lang-language-support) provides syntax highlighting, snippets, completions, hover information, signature help, go-to-definition, document symbols, formatting, and diagnostics for `.flr` files.

See the [extension repository](https://github.com/WooperLUA/fleur-lang-language-support) for installation and configuration instructions.

## Next Steps

- [Variables](/fleur-lang/guides/variables/)
- [Data Types](/fleur-lang/guides/data-types/)
- [Operators](/fleur-lang/guides/operators/)
- [Conditionals](/fleur-lang/guides/conditionals/)
- [Loops](/fleur-lang/guides/loops/)
- [Functions & Procedures](/fleur-lang/guides/functions/)
- [Modules & Imports](/fleur-lang/guides/modules/)
- [Packet Manager](/fleur-lang/guides/packet-manager/)
- [Standard Library](/fleur-lang/guides/stdlib/)
