import * as node_fs from "node:fs";
import * as node_path from "node:path";

export type ProjectConfig = {
    config_path: string;
    root_dir: string;
    name?: string;
    aliases: Record<string, string>;
    entry?: string;
};

export type PathResolutionOptions = {
    base_dir: string;
    aliases?: Record<string, string>;
    alias_root?: string;
};

let active_aliases: Record<string, string> = {};
let active_alias_root: string | undefined;

export const find_project_config_path = (start_dir: string = process.cwd()): string | null =>
{
    let current_dir = node_path.resolve(start_dir);

    while (true)
    {
        const config_path = node_path.join(current_dir, "fleur.json");
        if (node_fs.existsSync(config_path)) return config_path;

        const parent_dir = node_path.dirname(current_dir);
        if (parent_dir === current_dir) return null;
        current_dir = parent_dir;
    }
};

export const load_project_config = (start_dir: string = process.cwd()): ProjectConfig | null =>
{
    const config_path = find_project_config_path(start_dir);
    if (!config_path) return null;

    const root_dir = node_path.dirname(config_path);
    const aliases: Record<string, string> = {};
    let name: string | undefined;
    let entry: string | undefined;

    try
    {
        const parsed = JSON.parse(node_fs.readFileSync(config_path, "utf-8"));
        if (parsed && typeof parsed === "object")
        {
            if (typeof parsed.name === "string" && parsed.name.trim().length > 0)
            {
                name = parsed.name.trim();
            }

            if (typeof parsed.entry === "string" && parsed.entry.trim().length > 0)
            {
                entry = parsed.entry;
            }

            if (parsed.aliases && typeof parsed.aliases === "object")
            {
                for (const [alias, target] of Object.entries(parsed.aliases))
                {
                    if (typeof target === "string") aliases[alias] = target;
                }
            }
        }
    }
    catch
    {
        // Ignore parse errors and fall back to empty defaults.
    }

    return {config_path, root_dir, name, aliases, entry};
};

export const match_path_alias = (source: string, aliases: Record<string, string>): {alias: string; target: string} | null =>
{
    let matched_alias = "";
    let matched_target = "";

    for (const [alias, target] of Object.entries(aliases))
    {
        if (!alias) continue;

        if (
            source === alias ||
            source.startsWith(alias + "/") ||
            source.startsWith(alias + "\\")
        )
        {
            if (alias.length > matched_alias.length)
            {
                matched_alias = alias;
                matched_target = target;
            }
        }
    }

    if (!matched_alias) return null;
    return {alias: matched_alias, target: matched_target};
};

export const resolve_alias_path = (source: string, options: PathResolutionOptions): string =>
{
    const {base_dir, aliases = {}, alias_root} = options;
    const match = match_path_alias(source, aliases);

    if (match)
    {
        const suffix = source.length > match.alias.length
            ? source.slice(match.alias.length + 1)
            : "";
        const expanded_target = suffix
            ? node_path.join(match.target, suffix)
            : match.target;

        return node_path.resolve(alias_root ?? base_dir, expanded_target);
    }

    return node_path.resolve(base_dir, source);
};

export const configure_path_aliases = (
    aliases: Record<string, string> = {},
    alias_root?: string
): void =>
{
    active_aliases = aliases;
    active_alias_root = alias_root;
};

export const resolve_runtime_path = (source: string): string =>
{
    return resolve_alias_path(source, {
        base_dir:    process.cwd(),
        aliases:     active_aliases,
        alias_root:  active_alias_root
    });
};

export const resolve_runtime_alias = (source: string): string | null =>
{
    if (!match_path_alias(source, active_aliases)) return null;

    return resolve_alias_path(source, {
        base_dir:    process.cwd(),
        aliases:     active_aliases,
        alias_root:  active_alias_root
    });
};
