import {
    type FunctionValue,
    type MapValue,
    type NativeFunctionValue,
    type RuntimeValue,
    RuntimeValueType,
    type StringValue,
    type StructValue
} from "@types";
import {
    check_arg_type,
    check_args_length,
    fleur_to_js_value,
    js_to_fleur_value,
    stringify_value,
    throw_exception
} from "@utils";
import { YAML } from "bun";

export const yaml: StructValue =
    {
        type:       RuntimeValueType.Struct,
        identifier: "yaml",
        properties: new Map<string, RuntimeValue>(),
        methods:    new Map<string, any>([
            [
                "parse",
                {
                    type: RuntimeValueType.NativeFunction,
                    call: (args: RuntimeValue[]) =>
                          {
                              check_args_length(args, 1, "yaml::parse")
                              check_arg_type(args[0]!, RuntimeValueType.String, "yaml::parse")
                              const string = (args[0] as StringValue).value;
                              try
                              {
                                  const yaml = YAML.parse(string);
                                  return js_to_fleur_value(yaml);
                              }
                              catch (e: any)
                              {
                                  return throw_exception({
                                      type:     "Runtime",
                                      message:  `Failed to parse YAML`,
                                      metadata: e.message
                                  });
                              }
                          }
                } as NativeFunctionValue
            ],
            [
                "parse_as",
                {
                    type: RuntimeValueType.NativeFunction,
                    call: (args: RuntimeValue[]) =>
                          {
                              check_args_length(args, 2, "yaml::parse_as")
                              check_arg_type(args[0]!, RuntimeValueType.String, "yaml::parse_as")
                              check_arg_type(args[1]!, RuntimeValueType.Struct, "yaml::parse_as")
                              const string = (args[0] as StringValue).value;
                              const struct_decl = args[1] as StructValue;
                              if (!struct_decl.is_declaration)
                                  throw_exception({
                                      type:    "Runtime",
                                      message: "yaml::parse_as expects a struct declaration, not an instance."
                                  });

                              try
                              {
                                  const yaml = YAML.parse(string);
                                  const parsed_yaml: RuntimeValue = js_to_fleur_value(yaml);
                                  if (parsed_yaml.type !== RuntimeValueType.Map)
                                      throw_exception({
                                          type: 'Runtime',
                                          message:  "Internal parsing error",
                                      })
                                  const map: MapValue = parsed_yaml as MapValue;
                                  const instance = {
                                      type: RuntimeValueType.Struct,
                                      identifier: struct_decl.identifier,
                                      properties: new Map<string, RuntimeValue>(),
                                      methods: new Map<string, FunctionValue>(),
                                      fields: struct_decl.fields,
                                      is_declaration: false,
                                  } as StructValue;
                                  for (const {key, value} of map.elements)
                                  {
                                      const skey = stringify_value(key);
                                      instance.properties.set(skey, value);
                                  }
                                  return instance;
                              }
                              catch (e: any)
                              {
                                  return throw_exception({
                                      type:     "Runtime",
                                      message:  `Failed to parse YAML`,
                                      metadata: e.message
                                  });
                              }
                          }
                } as NativeFunctionValue
            ],
            [
                "string",
                {
                    type: RuntimeValueType.NativeFunction,
                    call: (args: RuntimeValue[]) =>
                          {
                              check_args_length(args, 1, "yaml::string");
                              check_arg_type(args[0]!, [RuntimeValueType.Map, RuntimeValueType.Struct], "yaml::string")
                              const js_obj = fleur_to_js_value(args[0]!);

                              try
                              {
                                  const yaml_str = YAML.stringify(js_obj, null, 2);
                                  return {type: RuntimeValueType.String, value: yaml_str} as StringValue;
                              }
                              catch (e: any)
                              {
                                  return throw_exception({
                                      type:     "Runtime",
                                      message:  `Failed to stringify YAML`,
                                      metadata: e.message
                                  });
                              }
                          }
                } as NativeFunctionValue
            ],
        ])
    };