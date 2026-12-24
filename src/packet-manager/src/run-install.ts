import {execSync} from "node:child_process";
import {existsSync, mkdirSync} from "node:fs";
import * as node_path from "node:path";
import {ANSI, parse_project_config} from "@utils";

export const run_install = async () =>
{
    const [config, _] = await parse_project_config();
    const deps = config.dependencies || {};
    const dep_names = Object.keys(deps);

    if (dep_names.length === 0)
    {
        console.log("No dependencies to install.");
        return;
    }

    const deps_dir = node_path.join(process.cwd(), '.fleur_deps');
    if (!existsSync(deps_dir)) mkdirSync(deps_dir);

    console.log(`${ANSI.CYAN}Installing ${dep_names.length} dependencies...${ANSI.RESET}`);

    for (const name of dep_names)
    {
        const url = deps[name];
        const target_dir = node_path.join(deps_dir, name);

        if (existsSync(target_dir))
        {
            console.log(`${ANSI.GRAY}Skipping ${name} (already installed)${ANSI.RESET}`);
            continue;
        }

        console.log(`${ANSI.YELLOW}Fetching ${name} from ${url}...${ANSI.RESET}`);

        try
        {
            execSync(`git clone ${url} ${target_dir}`, { stdio: 'inherit' });
            console.log(`${ANSI.GREEN}Successfully installed ${name}${ANSI.RESET}`);
        }
        catch (e)
        {
            console.error(`${ANSI.RED}Failed to install ${name}. Check the URL and your internet connection.${ANSI.RESET}`);
        }
    }
};