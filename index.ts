import {
    ANSI,
    FleurError,
    format_pretty_error,
    load_project_config,
    parse_project_config,
    resolve_alias_path,
    throw_exception
} from "@utils";
import {tokenize, Parser, optimize_statement} from "@compiler";
import {interpret, create_global_env, get_loaded_module_paths, reset_module_cache, start_repl} from "@runtime";
import {type ErrorValue} from "@types";
import * as node_path from "node:path";
import {
    chmodSync,
    closeSync,
    existsSync,
    fstatSync,
    mkdirSync,
    openSync,
    readFileSync,
    readSync,
    renameSync,
    rmSync,
    unwatchFile,
    watchFile,
    writeSync
} from "node:fs";
import type {Stats} from "node:fs";
import * as node_os from "node:os";
import {execSync} from "node:child_process";
import {run_install} from "@packet-manager";
import {embedded_docs} from "./src/docs-bundle.ts";

type EmbeddedScript = {
    source: string;
    file: string;
    optimize?: boolean;
};

const EMBEDDED_MAGIC = "FLEUR-EMBEDDED-SCRIPT-v1";
const EMBEDDED_TRAILER_SIZE = 8 + EMBEDDED_MAGIC.length;

const read_embedded_script = (): EmbeddedScript | null =>
{
    try
    {
        const fd = openSync(process.execPath, "r");
        try
        {
            const stat = fstatSync(fd);
            if (stat.size < EMBEDDED_TRAILER_SIZE) return null;

            const trailer = Buffer.allocUnsafe(EMBEDDED_TRAILER_SIZE);
            readSync(fd, trailer, 0, EMBEDDED_TRAILER_SIZE, stat.size - EMBEDDED_TRAILER_SIZE);
            if (trailer.toString("utf8", 8) !== EMBEDDED_MAGIC) return null;

            const payload_size = Number(trailer.readBigUInt64LE(0));
            if (!Number.isSafeInteger(payload_size) || payload_size <= 0 || payload_size > stat.size - EMBEDDED_TRAILER_SIZE)
            {
                return null;
            }

            const payload = Buffer.allocUnsafe(payload_size);
            readSync(fd, payload, 0, payload_size, stat.size - EMBEDDED_TRAILER_SIZE - payload_size);
            const parsed = JSON.parse(payload.toString("utf8"));
            if (parsed && typeof parsed.source === "string" && typeof parsed.file === "string")
            {
                return parsed as EmbeddedScript;
            }
            return null;
        }
        finally
        {
            closeSync(fd);
        }
    }
    catch
    {
        return null;
    }
};

const run_embedded_script = async (script: EmbeddedScript) =>
{
    const exe_dir = node_path.dirname(process.execPath);
    const project_config = load_project_config(exe_dir);
    const aliases = project_config?.aliases ?? {};
    const alias_root = project_config?.root_dir ?? exe_dir;
    const source_text = script.source;
    const file_path = script.file;

    try
    {
        reset_module_cache();

        const tokens = tokenize(source_text);
        const parser = new Parser(tokens, {
            base_dir:   exe_dir,
            aliases,
            alias_root,
            file_path
        });
        const ast = parser.parse();

        if (script.optimize)
        {
            ast.body = ast.body.map(stmt => optimize_statement(stmt));
        }

        const env = create_global_env(Bun.argv.slice(2), exe_dir, aliases, alias_root);
        env.source = source_text;
        env.file = file_path;
        interpret(ast, env);
    }
    catch (e)
    {
        if (e instanceof FleurError)
        {
            const error = e.value as ErrorValue;
            if (error.line !== undefined && error.column !== undefined)
            {
                error.source ??= source_text;
                error.file ??= file_path;
            }
            console.error(format_pretty_error(error));
        }
        else
        {
            console.error(e);
        }
        process.exit(1);
    }
};

const is_compiled_runtime = (): boolean =>
{
    const main = String(Bun.main ?? "").replace(/\\/g, "/");
    return main.includes("~BUN") || main.includes("$bunfs");
};

const build_runtime_executable = (): { path: string; cleanup: boolean } =>
{
    if (is_compiled_runtime())
    {
        return {path: process.execPath, cleanup: false};
    }

    const extension = process.platform === "win32" ? ".exe" : "";
    const temp_path = node_path.join(node_os.tmpdir(), `fleur-build-runtime-${process.pid}-${Date.now()}${extension}`);
    const repo_root = import.meta.dir;
    const entry_path = node_path.join(repo_root, "index.ts");
    const result = Bun.spawnSync([process.execPath, "build", "--compile", `--outfile=${temp_path}`, entry_path], {
        cwd:      repo_root,
        stdout:   "pipe",
        stderr:   "pipe",
    });

    if (result.exitCode !== 0)
    {
        rmSync(temp_path, {force: true});
        const stderr = result.stderr.toString();
        const stdout = result.stdout.toString();
        throw new Error(`Failed to build the fleur runtime executable.\n${stderr || stdout}`);
    }

    return {path: temp_path, cleanup: true};
};

const append_embedded_script = (source_path: string, output_path: string, payload: EmbeddedScript) =>
{
    const resolved_source = node_path.resolve(source_path);
    const resolved_output = node_path.resolve(output_path);
    if (resolved_source === resolved_output)
    {
        throw new Error("Refusing to overwrite the running fleur executable.");
    }

    const payload_bytes = Buffer.from(JSON.stringify(payload), "utf8");
    const trailer = Buffer.allocUnsafe(EMBEDDED_TRAILER_SIZE);
    trailer.writeBigUInt64LE(BigInt(payload_bytes.length), 0);
    trailer.write(EMBEDDED_MAGIC, 8, "utf8");

    mkdirSync(node_path.dirname(resolved_output), {recursive: true});

    const temp_output = `${resolved_output}.tmp-${process.pid}-${Date.now()}`;
    const source_fd = openSync(resolved_source, "r");
    const output_fd = openSync(temp_output, "w");

    try
    {
        const buffer = Buffer.allocUnsafe(1024 * 1024);
        let position = 0;
        while (true)
        {
            const read = readSync(source_fd, buffer, 0, buffer.length, position);
            if (read <= 0) break;
            writeSync(output_fd, buffer, 0, read);
            position += read;
        }
        writeSync(output_fd, payload_bytes);
        writeSync(output_fd, trailer);
    }
    finally
    {
        closeSync(source_fd);
        closeSync(output_fd);
    }

    try
    {
        rmSync(resolved_output, {force: true});
        renameSync(temp_output, resolved_output);
    }
    catch (e)
    {
        rmSync(temp_output, {force: true});
        throw e;
    }

    if (process.platform !== "win32")
    {
        chmodSync(resolved_output, 0o755);
    }
};

const main = async () =>
{
    const embedded_script = read_embedded_script();
    if (embedded_script)
    {
        await run_embedded_script(embedded_script);
        return;
    }

    const cmd = Bun.argv[2]
    const args = Bun.argv.slice(2)
    try
    {
        switch (cmd)
        {
            case 'run':
            case 'start':
            {
                const is_start = cmd === 'start';
                let path: string | undefined;
                let should_optimize = false;
                let should_show_tokens = false;
                let should_show_ast = false;
                let should_be_silent = false;
                let should_watch = false;
                const fleur_args: string[] = [];

                for (let i = 1; i < args.length; i++)
                {
                    const arg = args[i]!;
                    if (arg === '--optimize')
                    {
                        should_optimize = true;
                        continue;
                    }
                    if (arg === '--tokens')
                    {
                        should_show_tokens = true;
                        continue;
                    }
                    if (arg === '--ast')
                    {
                        should_show_ast = true;
                        continue;
                    }
                    if (arg === '--silent')
                    {
                        should_be_silent = true;
                        continue;
                    }
                    if (arg === '--watch')
                    {
                        should_watch = true;
                        continue;
                    }
                    if (!is_start && path === undefined)
                    {
                        path = arg;
                    }
                    else
                    {
                        fleur_args.push(arg);
                    }
                }

                const launch_dir = process.cwd();

                const resolve_execution = () =>
                {
                    const launch_config = load_project_config(launch_dir);
                    let requested_path: string;
                    let base_dir = launch_dir;

                    if (is_start)
                    {
                        if (!launch_config) return throw_exception({
                            type:    "MissingArgument",
                            message: "You must run 'fleur start' from a project with a fleur.json."
                        });
                        if (!launch_config.entry) return throw_exception({
                            type:    "MissingArgument",
                            message: `'${launch_config.config_path}' does not define an 'entry'. Add an 'entry' field to run 'fleur start'.`
                        });
                        requested_path = launch_config.entry;
                        base_dir = launch_config.root_dir;
                    }
                    else if (path === undefined)
                    {
                        return throw_exception({
                            type:    "MissingArgument",
                            message: "You must provide a .flr file."
                        });
                    }
                    else
                    {
                        requested_path = path;
                    }

                    const absolute_path = resolve_alias_path(requested_path, {
                        base_dir,
                        aliases:    launch_config?.aliases,
                        alias_root: launch_config?.root_dir
                    });

                    return {launch_config, requested_path, absolute_path};
                };

                const initial = resolve_execution();

                if (!existsSync(initial.absolute_path)) return throw_exception({
                    type:     "InvalidArgument",
                    message:  "Invalid file path.",
                    metadata: `\"${initial.requested_path}\"`
                });

                if (!initial.absolute_path.endsWith('.flr')) return throw_exception({
                    type:    "InvalidArgument",
                    message: "You must provide a file with the '.flr' extension.",
                });

                let has_announced_config = false;
                let last_target_path = initial.absolute_path;
                let last_config_path = initial.launch_config?.config_path;

                const run_once = async (): Promise<boolean> =>
                {
                    let source_text = "";
                    let absolute_path = last_target_path;

                    try
                    {
                        const resolved = resolve_execution();
                        absolute_path = resolved.absolute_path;
                        last_target_path = absolute_path;
                        last_config_path = resolved.launch_config?.config_path;

                        if (!existsSync(absolute_path)) return throw_exception({
                            type:     "InvalidArgument",
                            message:  "Invalid file path.",
                            metadata: `\"${resolved.requested_path}\"`
                        });

                        if (!absolute_path.endsWith('.flr')) return throw_exception({
                            type:    "InvalidArgument",
                            message: "You must provide a file with the '.flr' extension.",
                        });

                        const current_dir = node_path.dirname(absolute_path);

                        // Run relative paths (files, os::change_cwd, ...) from the script's
                        // directory instead of wherever the fleur executable was launched.
                        process.chdir(current_dir);

                        const project_config = load_project_config(current_dir) ?? resolved.launch_config;
                        const aliases = project_config?.aliases ?? {};
                        const alias_root = project_config?.root_dir ?? current_dir;
                        if (project_config?.config_path) last_config_path = project_config.config_path;

                        if (project_config && !should_be_silent && !has_announced_config)
                        {
                            console.log(`${ANSI.CYAN}'fleur.json' detected and loaded at "${project_config.config_path}"${ANSI.RESET}`);
                            has_announced_config = true;
                        }

                        reset_module_cache();

                        const bytes = await Bun.file(absolute_path).text();
                        source_text = bytes;
                        const tokens = tokenize(bytes);
                        const parser = new Parser(tokens, {
                            base_dir:   current_dir,
                            aliases,
                            alias_root,
                            file_path:  absolute_path
                        });
                        const ast = parser.parse();

                        if (should_show_tokens)
                        {
                            console.log(JSON.stringify(tokens, null, 2));
                        }

                        if (should_optimize)
                        {
                            ast.body = ast.body.map(stmt => optimize_statement(stmt));
                        }

                        if (should_show_ast)
                        {
                            console.log(JSON.stringify(ast, null, 2));
                        }

                        const env = create_global_env(fleur_args, current_dir, aliases, alias_root);
                        env.source = bytes;
                        env.file = absolute_path;
                        interpret(ast, env);
                        return true;
                    }
                    catch (e)
                    {
                        if (e instanceof FleurError)
                        {
                            const error = e.value as ErrorValue;
                            if (error.line !== undefined && error.column !== undefined)
                            {
                                error.source ??= source_text;
                                error.file ??= absolute_path;
                            }
                            console.error(format_pretty_error(error));
                        }
                        else
                        {
                            console.error(e);
                        }

                        if (!should_watch) process.exit(1);
                        return false;
                    }
                };

                await run_once();

                if (!should_watch) break;

                let watched_paths = new Set<string>();
                let rerun_timer: ReturnType<typeof setTimeout> | undefined;
                let rerunning = false;
                let rerun_pending = false;

                function on_change(current: Stats, previous: Stats)
                {
                    if (current.mtimeMs === previous.mtimeMs && current.size === previous.size) return;
                    schedule_rerun();
                }

                function refresh_watchers()
                {
                    const next_paths = new Set<string>();
                    next_paths.add(last_target_path);
                    if (last_config_path) next_paths.add(last_config_path);
                    for (const module_path of get_loaded_module_paths()) next_paths.add(module_path);

                    for (const watched_path of watched_paths)
                    {
                        if (!next_paths.has(watched_path)) unwatchFile(watched_path, on_change);
                    }
                    for (const next_path of next_paths)
                    {
                        if (!watched_paths.has(next_path)) watchFile(next_path, {interval: 100}, on_change);
                    }

                    watched_paths = next_paths;
                }

                async function rerun()
                {
                    if (rerunning)
                    {
                        rerun_pending = true;
                        return;
                    }

                    rerunning = true;
                    try
                    {
                        if (!should_be_silent) console.log(`${ANSI.CYAN}[fleur] Change detected, re-running...${ANSI.RESET}`);
                        await run_once();
                    }
                    finally
                    {
                        rerunning = false;
                        refresh_watchers();

                        if (rerun_pending)
                        {
                            rerun_pending = false;
                            schedule_rerun();
                        }
                    }
                }

                function schedule_rerun()
                {
                    if (rerun_timer) clearTimeout(rerun_timer);
                    rerun_timer = setTimeout(() =>
                    {
                        rerun_timer = undefined;
                        void rerun();
                    }, 100);
                }

                refresh_watchers();

                if (!should_be_silent)
                {
                    console.log(`${ANSI.CYAN}[fleur] Watching ${watched_paths.size} file(s). Press Ctrl+C to stop.${ANSI.RESET}`);
                }

                break;
            }
            case 'build':
            {
                let output_arg: string | undefined;
                let should_optimize = false;

                for (let i = 1; i < args.length; i++)
                {
                    const arg = args[i]!;
                    if (arg === '--optimize')
                    {
                        should_optimize = true;
                    }
                    else if (arg === '--output')
                    {
                        const next = args[++i];
                        if (!next) return throw_exception({
                            type:    "MissingArgument",
                            message: "Option '--output' requires an output path."
                        });
                        output_arg = next;
                    }
                    else
                    {
                        return throw_exception({
                            type:     "InvalidArgument",
                            message:  `Unexpected argument.`,
                            metadata: arg
                        });
                    }
                }

                const project_config = load_project_config(process.cwd());
                if (!project_config) return throw_exception({
                    type:    "MissingArgument",
                    message: "You must run 'fleur build' from a project with a fleur.json."
                });

                if (!project_config.entry) return throw_exception({
                    type:    "MissingArgument",
                    message: `'${project_config.config_path}' does not define an 'entry'. Add an 'entry' field to build the project.`
                });

                const project_name = project_config.name ?? node_path.basename(project_config.root_dir);
                const aliases = project_config.aliases;
                const alias_root = project_config.root_dir;
                const absolute_path = resolve_alias_path(project_config.entry, {
                    base_dir:   alias_root,
                    aliases,
                    alias_root
                });

                if (!absolute_path.endsWith('.flr')) return throw_exception({
                    type:    "InvalidArgument",
                    message: "The project entry must be a '.flr' file.",
                });

                if (!existsSync(absolute_path)) return throw_exception({
                    type:     "InvalidArgument",
                    message:  "Invalid file path.",
                    metadata: `\"${project_config.entry}\"`
                });

                const source_text = await Bun.file(absolute_path).text();
                const current_dir = node_path.dirname(absolute_path);

                try
                {
                    const tokens = tokenize(source_text);
                    const parser = new Parser(tokens, {
                        base_dir:   current_dir,
                        aliases,
                        alias_root,
                        file_path:  absolute_path
                    });
                    parser.parse();
                }
                catch (e)
                {
                    if (e instanceof FleurError)
                    {
                        const error = e.value as ErrorValue;
                        error.source ??= source_text;
                        error.file ??= absolute_path;
                        console.error(format_pretty_error(error));
                        process.exit(1);
                    }
                    throw e;
                }

                const extension = process.platform === "win32" ? ".exe" : "";
                const default_output = node_path.join("out", `${project_name}${extension}`);
                const output_path = node_path.resolve(process.cwd(), output_arg ?? default_output);

                const runtime = build_runtime_executable();
                try
                {
                    append_embedded_script(runtime.path, output_path, {
                        source:   source_text,
                        file:     absolute_path,
                        optimize: should_optimize || undefined,
                    });
                }
                finally
                {
                    if (runtime.cleanup) rmSync(runtime.path, {force: true});
                }

                console.log(`${ANSI.GREEN}Successfully built '${output_path}'${ANSI.RESET}`);
                break;
            }
            case 'check':
            {
                let file_arg: string | undefined;
                let use_stdin = false;
                let json_output = false;

                for (let i = 1; i < args.length; i++)
                {
                    if (args[i] === '--stdin')
                    {
                        use_stdin = true;
                    }
                    else if (args[i] === '--json')
                    {
                        json_output = true;
                    }
                    else if (file_arg === undefined)
                    {
                        file_arg = args[i];
                    }
                }

                if (!file_arg) return throw_exception({
                    type:    "MissingArgument",
                    message: "You must provide a .flr file."
                });

                const launch_config = load_project_config(process.cwd());
                const requested_path = file_arg;
                const absolute_path = resolve_alias_path(requested_path, {
                    base_dir:   process.cwd(),
                    aliases:    launch_config?.aliases,
                    alias_root: launch_config?.root_dir
                });
                const current_dir = node_path.dirname(absolute_path);

                if (!absolute_path.endsWith('.flr')) return throw_exception({
                    type:    "InvalidArgument",
                    message: "You must provide a file with the '.flr' extension.",
                });

                if (!use_stdin && !existsSync(absolute_path)) return throw_exception({
                    type:     "InvalidArgument",
                    message:  "Invalid file path.",
                    metadata: `\"${requested_path}\"`
                });

                const project_config = load_project_config(current_dir) ?? launch_config;
                const aliases = project_config?.aliases ?? {};
                const alias_root = project_config?.root_dir ?? current_dir;

                const source_text = use_stdin
                    ? readFileSync(0, "utf-8")
                    : await Bun.file(absolute_path).text();

                try
                {
                    const tokens = tokenize(source_text);
                    const parser = new Parser(tokens, {
                        base_dir:   current_dir,
                        aliases,
                        alias_root,
                        file_path:  absolute_path
                    });
                    parser.parse();

                    if (json_output)
                    {
                        console.log(JSON.stringify({ok: true}));
                    }
                    else
                    {
                        console.log(`ok: ${absolute_path}`);
                    }
                }
                catch (e)
                {
                    if (e instanceof FleurError)
                    {
                        const error = e.value as ErrorValue;
                        error.source ??= source_text;
                        error.file ??= absolute_path;

                        if (json_output)
                        {
                            const error_type = error.error_type === "Error" ? "Runtime" : (error.error_type || "Runtime");
                            console.log(JSON.stringify({
                                ok:    false,
                                error: {
                                    type:     error_type,
                                    message:  error.message,
                                    line:     error.line ?? null,
                                    column:   error.column ?? null,
                                    file:     error.file ?? absolute_path,
                                    metadata: error.metadata ?? null
                                }
                            }));
                        }
                        else
                        {
                            console.error(format_pretty_error(error));
                        }
                        process.exit(1);
                    }

                    if (json_output)
                    {
                        console.log(JSON.stringify({
                            ok:    false,
                            error: {
                                type:     "Internal",
                                message:  (e as Error)?.message ?? String(e),
                                line:     null,
                                column:   null,
                                file:     absolute_path,
                                metadata: null
                            }
                        }));
                    }
                    else
                    {
                        console.error(e);
                    }
                    process.exit(1);
                }
                break;
            }
            case 'repl':
            {
                const path = args[1];
                const launch_config = load_project_config(process.cwd());
                if (!path)
                {
                    await start_repl(null, launch_config?.aliases ?? {}, launch_config?.root_dir);
                    break;
                }

                const absolute_path = resolve_alias_path(path, {
                    base_dir:   process.cwd(),
                    aliases:    launch_config?.aliases,
                    alias_root: launch_config?.root_dir
                });
                const file = Bun.file(absolute_path);

                if (!await file.exists()) return throw_exception({
                    type:     'InvalidArgument',
                    message:  "Invalid file path.",
                    metadata: `\"${path}\"`
                });

                if (!absolute_path.endsWith('.flr')) return throw_exception({
                    type:    'InvalidArgument',
                    message: "You must provide a file with the '.flr' extension.",
                });

                const project_config = load_project_config(node_path.dirname(absolute_path)) ?? launch_config;
                const aliases = project_config?.aliases ?? {};
                const alias_root = project_config?.root_dir ?? node_path.dirname(absolute_path);

                await start_repl(file, aliases, alias_root);
                break;
            }
            case 'pkg':
            {
                const sub_cmd = args[1];

                if (!sub_cmd)
                {
                    console.log("Usage: fleur pkg <command>\n\nCommands:\n  init                Create a new fleur.json file\n  install             Download dependencies from fleur.json\n  add <git-url>       Add a dependency, read its name, and install it");
                    break;
                }

                if (sub_cmd === 'init')
                {
                    const config_path = node_path.join(process.cwd(), 'fleur.json');
                    const src_path = node_path.join(process.cwd(), 'src');
                    const public_index_path = node_path.join(process.cwd(), 'index.flr');
                    const entry_point_path = node_path.join(src_path, 'main.flr');
                    const file = Bun.file(config_path);

                    if (await file.exists())
                    {
                        console.error(`${ANSI.RED}[fleur] -> fleur.json already exists in this directory.${ANSI.RESET}`);
                        process.exit(1);
                    }

                    const default_config = {
                        name:         node_path.basename(process.cwd()),
                        description:  "an awesome fleur project.",
                        version:      "1.0.0",
                        entry:        "src/main.flr",
                        dependencies: {},
                        aliases:      {
                            "@": "./src"
                        }
                    };

                    await Bun.write(config_path, JSON.stringify(default_config, null, 2));
                    if (!existsSync(src_path)) mkdirSync(src_path, {recursive: true})
                    if (!existsSync(public_index_path)) await Bun.write(public_index_path, "// index.flr should be used in libraries to import public functions, procedures, structs... and to re-export them in a single place for easier imports.");
                    if (!existsSync(entry_point_path)) await Bun.write(entry_point_path, "io::print(\"Hello, fleur !\");");
                    console.log(`${ANSI.GREEN}Successfully created the fleur project${ANSI.RESET}`);
                }
                else if (sub_cmd === 'install')
                {
                    await run_install();
                }
                else if (sub_cmd === 'add')
                {
                    if (!args[2])
                    {
                        console.error(`${ANSI.RED}[fleur] -> Usage: fleur pkg add <git-url>${ANSI.RESET}`);
                        process.exit(1);
                    }

                    const pkg_url = args[2]!;
                    const deps_dir = node_path.join(process.cwd(), '.fleur_deps');
                    if (!existsSync(deps_dir)) mkdirSync(deps_dir);

                    let temp_name = pkg_url.replace(/\/$/, '').split('/').pop() || 'unknown-pkg';
                    if (temp_name.endsWith('.git')) temp_name = temp_name.slice(0, -4);

                    const temp_target_dir = node_path.join(deps_dir, temp_name);

                    if (!existsSync(temp_target_dir))
                    {
                        console.log(`${ANSI.YELLOW}Fetching repository to read package name...${ANSI.RESET}`);
                        try
                        {
                            execSync(`git clone ${pkg_url} ${temp_target_dir}`, {stdio: 'inherit'});
                        }
                        catch (e)
                        {
                            console.error(`${ANSI.RED}Failed to clone ${pkg_url}.${ANSI.RESET}`);
                            process.exit(1);
                        }
                    }

                    let final_name = temp_name;
                    const cloned_config_path = node_path.join(temp_target_dir, 'fleur.json');

                    if (existsSync(cloned_config_path))
                    {
                        try
                        {
                            const cloned_config = JSON.parse(await Bun.file(cloned_config_path).text());
                            if (cloned_config.name && typeof cloned_config.name === 'string')
                            {
                                final_name = cloned_config.name;
                            }
                        }
                        catch (e)
                        {
                            // Ignore parse errors, fallback to temp_name
                        }
                    }
                    else
                    {
                        console.log(`${ANSI.YELLOW}Warning: Repository does not have a fleur.json. Falling back to URL name '${temp_name}'.${ANSI.RESET}`);
                    }

                    if (final_name !== temp_name)
                    {
                        const final_target_dir = node_path.join(deps_dir, final_name);

                        if (existsSync(final_target_dir))
                        {
                            rmSync(temp_target_dir, {recursive: true, force: true});
                            console.log(`${ANSI.GRAY}Skipping rename: '${final_name}' is already installed.${ANSI.RESET}`);
                        }
                        else
                        {
                            renameSync(temp_target_dir, final_target_dir);
                            console.log(`${ANSI.CYAN}Renamed folder to match package name: '${final_name}'${ANSI.RESET}`);
                        }
                    }

                    const [config, config_path] = await parse_project_config();
                    if (!config.dependencies) config.dependencies = {};

                    config.dependencies[final_name] = pkg_url;
                    await Bun.write(config_path, JSON.stringify(config, null, 2));

                    console.log(`${ANSI.GREEN}Successfully added '${final_name}' to fleur.json${ANSI.RESET}`);
                }
                else if (sub_cmd === 'version')
                {
                    if (!args[2])
                    {
                        console.error(`${ANSI.RED}[fleur] -> Usage: fleur pkg version <major|minor|patch>${ANSI.RESET}`);
                        process.exit(1);
                    }

                    const version_selector = args[2]!;
                    const [config, config_path] = await parse_project_config();
                    const current_version = (config.version as string).split('.').map(s => Number(s)); // [1, 0, 0]
                    let index_to_change = -1;
                    switch (version_selector)
                    {
                        case 'major':
                            index_to_change = 0;
                            break;
                        case 'minor':
                            index_to_change = 1;
                            break;
                        case 'patch':
                            index_to_change = 2;
                            break;
                    }
                    if (index_to_change === -1)
                    {
                        console.error(`${ANSI.RED}[fleur] -> Usage: fleur pkg version <major|minor|patch>${ANSI.RESET}`);
                        process.exit(1);
                    }
                    current_version[index_to_change]! = current_version[index_to_change]! + 1;
                    const formated_version = current_version.join('.');
                    config.version = formated_version;

                    await Bun.write(config_path, JSON.stringify(config, null, 2));
                    console.log(`${ANSI.GREEN}Successfully updated the project's version to '${formated_version}'${ANSI.RESET}`);
                }
                else
                {
                    console.error(`${ANSI.RED}[fleur] -> Unknown pkg command: '${sub_cmd}'${ANSI.RESET}`);
                }
                break;
            }

            case 'docs':
            {
                const module = args[1];
                const method = args[2];

                if (!module || !method)
                {
                    console.error(`${ANSI.RED}[fleur] -> Usage: fleur docs <module> <method>${ANSI.RESET}`);
                    process.exit(1);
                }

                let guides_root: string | undefined;
                for (const start of [process.cwd(), import.meta.dir])
                {
                    let dir = start;
                    while (true)
                    {
                        const candidate = node_path.join(dir, 'docs/src/content/docs/guides');
                        if (existsSync(candidate))
                        {
                            guides_root = candidate;
                            break;
                        }

                        const parent = node_path.dirname(dir);
                        if (parent === dir) break;
                        dir = parent;
                    }

                    if (guides_root) break;
                }

                const module_name = module.toLowerCase().replace(/\.md$/, '');
                const candidates = [
                    `stdlib/${module_name}.md`,
                    `stdlib/${module_name}s.md`,
                    `${module_name}.md`,
                    `${module_name}s.md`,
                ];

                let doc_content: string | undefined;
                if (guides_root)
                {
                    for (const candidate of candidates)
                    {
                        const candidate_path = node_path.join(guides_root, candidate);
                        if (existsSync(candidate_path))
                        {
                            doc_content = readFileSync(candidate_path, 'utf8');
                            break;
                        }
                    }
                }

                if (doc_content === undefined)
                {
                    for (const candidate of candidates)
                    {
                        const embedded = embedded_docs[candidate.replace(/\\/g, '/')];
                        if (embedded !== undefined)
                        {
                            doc_content = embedded;
                            break;
                        }
                    }
                }

                if (doc_content === undefined)
                {
                    console.error(`${ANSI.RED}[fleur] -> Unknown documentation module '${module}'.${ANSI.RESET}`);
                    process.exit(1);
                }

                const requested = method.trim().split('(')[0]!.trim().split(/::|\./).pop()!.toLowerCase();
                const canonical_module = ['arrays', 'sets', 'maps', 'structs', 'ranges', 'errors'].includes(module_name)
                    ? module_name.slice(0, -1)
                    : module_name;

                const matches: {
                    namespace: string;
                    signature: string;
                    return_type?: string;
                    description: string
                }[] = [];
                let in_code_block = false;
                let current_section = "";

                for (const line of doc_content.split(/\r?\n/))
                {
                    const trimmed = line.trim();
                    if (trimmed.startsWith('```'))
                    {
                        in_code_block = !in_code_block;
                        continue;
                    }
                    if (in_code_block) continue;

                    if (trimmed.startsWith('#'))
                    {
                        const heading = trimmed.replace(/^#+\s*/, '').trim();
                        const heading_code = /`([^`]+)`/.exec(heading);
                        current_section = heading_code ? heading_code[1]!.trim() : heading;
                        continue;
                    }

                    if (!trimmed.startsWith('|')) continue;

                    const cells = trimmed.split('|').slice(1, -1).map(cell => cell.trim());
                    if (cells.length < 2) continue;

                    const signature_match = /`([^`]+)`/.exec(cells[0]!);
                    if (!signature_match) continue;

                    const signature = signature_match[1]!.trim();
                    const signature_name = signature.split('(')[0]!.trim().split(/::|\./).pop()!.trim().toLowerCase();
                    if (signature_name !== requested) continue;

                    const namespace = current_section === canonical_module || current_section.startsWith(`${canonical_module}.`)
                        ? current_section
                        : canonical_module;

                    if (cells.length >= 3)
                        matches.push({
                            namespace,
                            signature,
                            return_type: cells[1]!.replace(/`/g, ''),
                            description: cells.slice(2).join(' | '),
                        });
                    else
                        matches.push({
                            namespace,
                            signature,
                            description: cells.slice(1).join(' | '),
                        });
                }

                if (matches.length === 0)
                {
                    console.error(`${ANSI.RED}[fleur] -> No documentation found for '${method}' in module '${module}'.${ANSI.RESET}`);
                    process.exit(1);
                }

                const paint_signature = (signature: string, fallback_namespace?: string): string =>
                {
                    const open = signature.indexOf('(');
                    const head = open === -1 ? signature : signature.slice(0, open);
                    const tail = open === -1 ? '' : signature.slice(open);

                    const namespace_match = /^(.*)(::|\.)([^:.]+)$/.exec(head);
                    const namespace = namespace_match ? namespace_match[1] : fallback_namespace;
                    const separator = namespace_match
                        ? namespace_match[2]
                        : (fallback_namespace !== undefined ? (open === -1 ? '.' : '::') : undefined);
                    const name = namespace_match ? namespace_match[3]! : head;

                    let result = '';
                    if (namespace !== undefined && separator !== undefined)
                    {
                        result += `${ANSI.CYAN}${namespace}${ANSI.GRAY}${separator}`;
                    }
                    result += `${ANSI.GREEN}${name}`;

                    if (tail)
                    {
                        const close = tail.lastIndexOf(')');
                        if (close === -1)
                        {
                            result += `${ANSI.GRAY}${tail}`;
                        }
                        else
                        {
                            const params = tail.slice(1, close);
                            result += `${ANSI.GRAY}(${ANSI.WHITE}${params}${ANSI.GRAY})`;
                            if (close < tail.length - 1)
                            {
                                result += `${ANSI.GRAY}${tail.slice(close + 1)}`;
                            }
                        }
                    }

                    return `${result}${ANSI.RESET}`;
                };

                for (const match of matches)
                {
                    const has_namespace = match.signature.includes('::') || match.signature.includes('.');
                    const display_signature = paint_signature(match.signature, has_namespace ? undefined : match.namespace);

                    console.log(match.return_type
                        ? `${display_signature} ${ANSI.GRAY}->${ANSI.CYAN} ${match.return_type}${ANSI.RESET}`
                        : display_signature);

                    if (match.description)
                        console.log(`  ${match.description}`);
                }

                break;
            }

            case 'help':
            {
                const {RESET, YELLOW, GREEN, CYAN, GRAY, BOLD} = ANSI;

                const commands = [
                    {
                        cmd:   ['run', '[.flr file] [--optimize, --tokens, --ast, --silent, --watch] [args...]', '  Executes a .flr file.'],
                        color: YELLOW
                    },
                    {
                        cmd:   ['start', '[--optimize, --tokens, --ast, --silent, --watch] [args...]', '  Executes the project entry defined in fleur.json.'],
                        color: YELLOW
                    },
                    {
                        cmd:   ['build', '[--output path] [--optimize]', '  Packages the project entry into a standalone executable.'],
                        color: YELLOW
                    },
                    {
                        cmd:   ['check', '[.flr file] [--stdin] [--json]', '\t  Parses a .flr file without executing it.'],
                        color: YELLOW
                    },
                    {
                        cmd:   ['docs', '<module> <method>', '\t  Displays documentation for a module member.'],
                        color: CYAN
                    },
                    {cmd: ['pkg', '[init | install | add | version]', '    Manage Fleur packages.'], color: CYAN},
                    {
                        cmd:   ['repl', '[.flr file]', '\t      Runs a live REPL, optionally preloading a file.'],
                        color: CYAN
                    },
                    {cmd: ['help', '', '\t      Displays all available commands.'], color: GREEN},
                ];

                console.log(`${GRAY}-----------------------------------------------------------------${RESET}`);
                console.log(`${BOLD}Commands:${RESET}\n`);

                for (const command of commands)
                {
                    const {cmd, color} = command;
                    const [name, arg, desc] = cmd;
                    console.log(`  ${color}${name!.padEnd(8)}${GRAY}${arg!.padEnd(24)}${RESET}${desc}`);
                }
                console.log(`${GRAY}-----------------------------------------------------------------${RESET}`);
                break;
            }
            default:
            {
                return throw_exception({
                    type:     'InvalidArgument',
                    message:  "Unknown command. Use fleur help to see all available commands.",
                    metadata: cmd
                })
            }
        }
    }
    catch (e: any)
    {
        if (e instanceof FleurError)
        {
            console.error(`${ANSI.RED}[fleur] -> ${(e.value as ErrorValue).message}${ANSI.RESET}`);
        }
        else if (e.message)
        {
            console.error(e.message);
        }
    }
}

main()
