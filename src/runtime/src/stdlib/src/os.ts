import {
    type NativeFunctionValue,
    type NumberValue,
    type RuntimeValue,
    RuntimeValueType,
    type StringValue,
    type StructValue,
} from "@types";
import {check_arg_type, check_args_length, resolve_runtime_path, throw_exception,} from "@utils";

import * as node_os from "node:os";
import {execSync} from "node:child_process";
import fs from "node:fs";

const cwd: StringValue = {
    type:  RuntimeValueType.String,
    value: process.cwd(),
};

export const sync_cwd = () =>
{
    cwd.value = process.cwd();
};

export const os: StructValue = {
    type:       RuntimeValueType.Struct,
    identifier: "os",
    properties: new Map<string, RuntimeValue>([
        [
            "platform",
            {
                type:  RuntimeValueType.String,
                value: process.platform
            }
        ],
        [
            "homedir",
            {
                type:  RuntimeValueType.String,
                value: node_os.homedir()
            },
        ],
        [
            "cwd",
            cwd
        ],
        [
            "env",
            {
                type:         RuntimeValueType.Struct,
                identifier:   "os_env",
                properties:   new Map<string, RuntimeValue>([]),
                methods:      new Map<string, any>([
                    [
                        "get",
                        {
                            type: RuntimeValueType.NativeFunction,
                            call: (args: RuntimeValue[]) =>
                                  {
                                      check_args_length(args, 1, "os.env::get");
                                      check_arg_type(args[0]!, RuntimeValueType.String, "os.env::get");
                                      const key = (args[0] as StringValue).value;
                                      const val = process.env[key];

                                      if (val === undefined)
                                      {
                                          return {type: RuntimeValueType.Null, value: null};
                                      }

                                      return {type: RuntimeValueType.String, value: val} as StringValue;
                                  },
                        } as NativeFunctionValue,
                    ],
                    [
                        "set",
                        {
                            type: RuntimeValueType.NativeFunction,
                            call: (args: RuntimeValue[]) =>
                                  {
                                      check_args_length(args, 2, "os.env::set");
                                      check_arg_type(args[0]!, RuntimeValueType.String, "os.env::set");
                                      check_arg_type(args[1]!, RuntimeValueType.String, "os.env::set");
                                      process.env[(args[0] as StringValue).value] = (args[1] as StringValue).value;
                                      return {type: RuntimeValueType.Null, value: null};
                                  },
                        } as NativeFunctionValue,
                    ],
                    [
                        "remove",
                        {
                            type: RuntimeValueType.NativeFunction,
                            call: (args: RuntimeValue[]) =>
                                  {
                                      check_args_length(args, 1, "os.env::remove");
                                      check_arg_type(args[0]!, RuntimeValueType.String, "os.env::remove");
                                      delete process.env[(args[0] as StringValue).value];
                                      return {type: RuntimeValueType.Null, value: null};
                                  },
                        } as NativeFunctionValue,
                    ],
                ]),
                is_immutable: true,
            }
        ]
    ]),
    methods:    new Map<string, any>([
        [
            "exit",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "os::exit");
                          check_arg_type(args[0]!, RuntimeValueType.Number, "os::exit");
                          const code = (args[0] as NumberValue).value;
                          process.exit(code);
                      },
            } as NativeFunctionValue,
        ],
        [
            "exec",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "os::exec");
                          check_arg_type(args[0]!, RuntimeValueType.String, "os::exec");
                          const command = (args[0] as StringValue).value;

                          try
                          {
                              // execSync returns a Buffer, we convert it to a string and trim trailing newlines
                              const output = execSync(command, {encoding: "utf-8"});
                              return {type: RuntimeValueType.String, value: output.trimEnd()} as StringValue;
                          }
                          catch (e: any)
                          {
                              const exitCode = e.status !== undefined ? e.status : "unknown";
                              throw_exception({
                                  type:    "Runtime",
                                  message: `os::exec failed with exit code ${exitCode}.`
                              });
                              return {type: RuntimeValueType.Null, value: null};
                          }
                      },
            } as NativeFunctionValue,
        ],
        [
            "change_cwd",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "os::change_cwd");
                          check_arg_type(args[0]!, RuntimeValueType.String, "os:change_cwd");
                          const path = resolve_runtime_path((args[0] as StringValue).value);

                          try
                          {
                              if (!fs.existsSync(path))
                              {
                                  throw_exception({
                                      type:    "Runtime",
                                      message: `Cannot change working directory to '${path}': Directory does not exist.`
                                  });
                              }
                              process.chdir(path);
                              sync_cwd();
                              return {type: RuntimeValueType.Null, value: null};
                          }
                          catch (e: any)
                          {
                              if (e.name === "FleurError") throw e;

                              throw_exception({
                                  type:    "Runtime",
                                  message: `Failed to change working directory to '${path}': ${e.message}`
                              });
                              return {type: RuntimeValueType.Null, value: null};
                          }
                      }
            }
        ]
    ]),
};