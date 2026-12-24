import node_path from "node:path";
import {ANSI} from "./ansi";

export const parse_project_config = async () =>
{
    const config_path = node_path.join(process.cwd(), 'fleur.json');
    const file = Bun.file(config_path);

    if (!await file.exists())
    {
        console.error(`${ANSI.RED}[fleur] -> Local fleur.json not found. Run 'fleur pkg init' first.${ANSI.RESET}`);
        process.exit(1);
    }

    return [JSON.parse(await file.text()), config_path];
}