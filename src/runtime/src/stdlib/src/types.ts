import {
    type BooleanValue,
    type NativeFunctionValue,
    type NumberValue,
    type RangeValue,
    type RuntimeValue,
    RuntimeValueType,
    type StringValue,
    type StructValue,
} from "@types";
import {check_arg_type, check_args_length, stringify_value} from "@utils";
import {validate_runtime_type} from "@runtime";

export const types: StructValue = {
    type:       RuntimeValueType.Struct,
    identifier: "types",
    properties: new Map<string, RuntimeValue>(),
    methods:    new Map<string, any>([
        [
            "of",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "types::of");

                          const value = args[0]!;

                          return {
                              type:  RuntimeValueType.String,
                              value: value.type,
                          } as StringValue;
                      },
            } as NativeFunctionValue,
        ],
        [
            "check",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "types::check");
                          check_arg_type(args[1]!, RuntimeValueType.String, "types::check");

                          const value = args[0]!;
                          const type_name = (args[1] as StringValue);
                          let valid = true;
                          try
                          {
                              validate_runtime_type(value, [type_name.value], `types::check`);
                          }
                          catch (err)
                          {
                              valid = false;
                          }
                          return {
                              type:  RuntimeValueType.Boolean,
                              value: valid,
                          } as BooleanValue;
                      },
            } as NativeFunctionValue,
        ],
        [
            "number",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "types::number");
                          const value = (args[0] as any).value
                          const num = Number(value);
                          return {type: RuntimeValueType.Number, value: Number.isNaN(num) ? 0 : num};
                      },
            } as NativeFunctionValue,
        ],
        [
            "string",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "types::string");
                          return {type: RuntimeValueType.String, value: stringify_value(args[0])};
                      },
            } as NativeFunctionValue,
        ],
        [
            "boolean",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "types::boolean");
                          const arg = args[0]!;
                          switch (arg.type)
                          {
                              case RuntimeValueType.Range:
                              {
                                  const range = arg as RangeValue;
                                  const start = (range.start as NumberValue).value;
                                  const end = (range.end as NumberValue).value;
                                  return {type: RuntimeValueType.Boolean, value: start <= end};
                              }
                              default:
                              {
                                  const value = (args[0] as any).value
                                  return {type: RuntimeValueType.Boolean, value: Boolean(value)};
                              }
                          }
                      },
            } as NativeFunctionValue,
        ],
    ]),
};
