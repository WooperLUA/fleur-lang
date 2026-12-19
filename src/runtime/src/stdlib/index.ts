import {RuntimeValueType} from "@types";
import {type Environment} from "@runtime";
import {io} from "./src/io";
import {math} from "./src/math";
import {time} from "./src/time";
import {str} from "./src/str";
import {types} from "./src/types.ts";
import {file} from "./src/file.ts";
import {encoding} from "./src/encoding.ts";
import {ffi} from "./src/ffi.ts";
import {os, sync_cwd} from "./src/os.ts";
import {reflect} from "./src/reflect.ts";
import {regex} from "./src/regex.ts";
import {crypto} from "./src/crypto.ts";
import {json} from "./src/json.ts";
import {http} from "./src/http.ts";
import {test} from "./src/test.ts";
import {tui} from "./src/tui.ts";
import {dir} from "./src/dir.ts";
import {yaml} from "./src/yaml.ts";

export const setup_stdlib = (env: Environment, args: string[] = []) =>
{
    sync_cwd();

    const args_val = io.properties.get("args") as any;
    if (args_val)
    {
        args_val.elements = args.map(arg => ({type: RuntimeValueType.String, value: arg}));
    }

    env.declare("types", types, true);
    env.declare("io", io, true);
    env.declare("math", math, true);
    env.declare("str", str, true);
    env.declare("time", time, true);
    env.declare("file", file, true);
    env.declare("encoding", encoding, true);
    env.declare("ffi", ffi, true);
    env.declare("os", os, true);
    env.declare("reflect", reflect, true);
    env.declare("regex", regex, true);
    env.declare("crypto", crypto, true);
    env.declare("json", json, true);
    env.declare("http", http, true);
    env.declare("test", test, true);
    env.declare("tui", tui, true);
    env.declare("dir", dir, true);
    env.declare("yaml", yaml, true);
};
