import type {NativeFunctionValue, NullValue, RuntimeValue, StructValue,} from "@types";
import {
    type ArrayValue,
    type BooleanValue,
    type NumberValue,
    type RangeValue,
    RuntimeValueType,
    type StringValue,
} from "@types";
import {
    check_arg_type,
    check_args_length,
    check_mutability,
    get_range_iteration,
    stringify_value,
    throw_exception,
} from "@utils";

export const str: StructValue = {
    type:       RuntimeValueType.Struct,
    identifier: "str",
    properties: new Map<string, RuntimeValue>(),
    methods:    new Map<string, any>([
        [
            "length",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "str::length");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::length");
                          const value = (args[0] as StringValue).value
                          return {type: RuntimeValueType.Number, value: value.length};
                      },
            } as NativeFunctionValue,
        ],
        [
            "trim",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "str::trim");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::trim");
                          const value = (args[0] as StringValue).value
                          return {type: RuntimeValueType.String, value: value.trim()};
                      },
            } as NativeFunctionValue,
        ],
        [
            "upper",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "str::upper");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::upper");
                          const value = (args[0] as StringValue).value
                          return {type: RuntimeValueType.String, value: value.toUpperCase()};
                      },
            } as NativeFunctionValue,
        ],
        [
            "lower",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "str::lower");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::lower");
                          const value = (args[0] as StringValue).value
                          return {type: RuntimeValueType.String, value: value.toLowerCase()};
                      },
            } as NativeFunctionValue,
        ],
        [
            "contains",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "str::contains");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::contains");
                          check_arg_type(args[1]!, RuntimeValueType.String, "str::contains");
                          const [str, substr]: string[] = args.map(a => (a as any).value);
                          return {type: RuntimeValueType.Boolean, value: str!.includes(substr!)};
                      },
            } as NativeFunctionValue,
        ],
        [
            "at",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "str::at");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::at");
                          check_arg_type(args[1]!, RuntimeValueType.Number, "str::at");
                          const value = (args[0] as StringValue).value
                          const index = (args[1] as NumberValue).value;
                          const char = value.at(index);
                          return char ?? {type: RuntimeValueType.Null, value: null};
                      },
            } as NativeFunctionValue,
        ],
        [
            "slice",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "str::slice");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::slice");
                          check_arg_type(args[1]!, RuntimeValueType.Range, "str::slice");

                          const str = (args[0] as StringValue).value;
                          const range = args[1] as RangeValue;

                          const {start: startVal, end: endVal, step, epsilon} = get_range_iteration(range, "str::slice");

                          const len = str.length;

                          const start = startVal < 0 ? len + startVal : startVal;
                          const end = endVal < 0 ? len + endVal : endVal;

                          const elements: string[] = [];

                          for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
                          {
                              if (i >= 0 && i < len)
                              {
                                  elements.push(str[i]!);
                              }
                          }

                          return {
                              type:  RuntimeValueType.String,
                              value: elements.join(''),
                          } as StringValue;
                      },
            } as NativeFunctionValue,
        ],
        [
            "join",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          if (args.length < 2) throw_exception({
                              type:    "Runtime",
                              message: `str::join expects at least 2 arguments.`
                          });
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::join");
                          const separator = (args[0]! as StringValue).value;
                          const strs = args.slice(1).map(x => stringify_value(x));
                          return {type: RuntimeValueType.String, value: strs.join(separator)};
                      },
            } as NativeFunctionValue,
        ],
        [
            "concat",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          return {type: RuntimeValueType.String, value: args.map(a => stringify_value(a)).join("")};
                      },
            } as NativeFunctionValue,
        ],
        [
            "unicode",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "str::unicode");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::unicode");
                          const value = (args[0] as StringValue).value
                          if (value.length > 1) return throw_exception({
                              type:    "Runtime",
                              message: `You must provide a string of length 1 (a character)`
                          })
                          const unicode = value.codePointAt(0);
                          return {type: RuntimeValueType.Number, value: unicode} as NumberValue
                      },
            } as NativeFunctionValue,
        ],
        [
            "prefixed",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "str::prefixed");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::prefixed");
                          check_arg_type(args[1]!, RuntimeValueType.String, "str::prefixed");
                          const value = (args[0] as StringValue).value
                          const prefix = (args[1] as StringValue).value
                          return {type: RuntimeValueType.Boolean, value: value.startsWith(prefix)} as BooleanValue
                      },
            } as NativeFunctionValue,
        ],
        [
            "suffixed",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "str::suffixed");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::suffixed");
                          check_arg_type(args[1]!, RuntimeValueType.String, "str::suffixed");
                          const value = (args[0] as StringValue).value
                          const prefix = (args[1] as StringValue).value
                          return {type: RuntimeValueType.Boolean, value: value.endsWith(prefix)} as BooleanValue
                      },
            } as NativeFunctionValue,
        ],
        [
            "replace",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 3, "str::replace");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::replace");
                          check_arg_type(args[1]!, RuntimeValueType.String, "str::replace");
                          check_arg_type(args[2]!, RuntimeValueType.String, "str::replace");
                          const string = (args[0] as StringValue).value
                          const search = (args[1] as StringValue).value
                          const replacement = (args[2] as StringValue).value
                          return {
                              type:  RuntimeValueType.String,
                              value: string.replace(search, replacement)
                          } as StringValue
                      },
            } as NativeFunctionValue,
        ],
        [
            "split",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "str::split");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::split");
                          check_arg_type(args[1]!, RuntimeValueType.String, "str::split");
                          const string = (args[0] as StringValue).value
                          const splitter = (args[1] as StringValue).value
                          const strings = string.split(splitter)
                                                .map(s => ({type: RuntimeValueType.String, value: s} as StringValue))
                          return {type: RuntimeValueType.Array, elements: strings} as ArrayValue
                      },
            } as NativeFunctionValue,
        ],
        [
            "index",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "str::index");
                          check_arg_type(args[0]!, RuntimeValueType.String, "str::index");
                          check_arg_type(args[1]!, RuntimeValueType.String, "str::index");
                          const string = (args[0] as StringValue).value
                          const value = (args[1] as StringValue).value
                          const idx = string.indexOf(value)
                          return idx === -1 ? {type: RuntimeValueType.Null, value: null} as NullValue
                              : {type: RuntimeValueType.Number, value: idx} as NumberValue
                      },
            } as NativeFunctionValue,
        ],
        [
            "format",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          if (args.length < 1)
                          {
                              return throw_exception({
                                  type:    "Runtime",
                                  message: "str::format expects at least 1 argument (the format string)",
                              });
                          }

                          check_arg_type(args[0]!, RuntimeValueType.String, "str::format");
                          const str = (args[0] as StringValue).value;
                          const values = args.slice(1).map(a => stringify_value(a));

                          let value_idx = 0;
                          let buffer = "";

                          for (let i = 0; i < str.length; i++)
                          {
                              const c = str[i]!;

                              if (c === '\\' && str[i + 1] === '%')
                              {
                                  buffer += '%';
                                  i++;
                              }
                              else if (c === '%')
                              {
                                  if (value_idx < values.length)
                                  {
                                      buffer += values[value_idx++];
                                  }
                                  else
                                  {
                                      return throw_exception({
                                          type:    "Runtime",
                                          message: `str::format expects at least ${value_idx + 1} values, but only ${values.length} were provided for string: "${str}"`,
                                      });
                                  }
                              }
                              else
                              {
                                  buffer += c;
                              }
                          }

                          if (value_idx < values.length)
                          {
                              return throw_exception({
                                  type:    "Runtime",
                                  message: `str::format received ${values.length} values, but the format string only had ${value_idx} '%' placeholders.`,
                              });
                          }

                          return {type: RuntimeValueType.String, value: buffer} as StringValue;
                      },
            } as NativeFunctionValue,
        ],
        [
            "reverse",
            {
                type:      RuntimeValueType.NativeFunction,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "str::reverse");
                               check_arg_type(args[0]!, RuntimeValueType.String, "str::reverse");

                               const str = (args[0] as StringValue).value;

                               return {type: RuntimeValueType.String, value: Array.from(str).reverse().join('')} as StringValue;
                           },
            } as NativeFunctionValue,
        ],
    ]),
};
