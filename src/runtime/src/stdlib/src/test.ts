import {
    type ArrayValue,
    type BooleanValue,
    type MapValue,
    type NativeFunctionValue,
    type RuntimeValue,
    RuntimeValueType,
    type SetValue,
    type StringValue,
    type StructValue
} from "@types";
import {
    call_fleur_function,
    check_arg_type,
    check_args_length,
    FleurError,
    is_equal,
    stringify_value,
    throw_exception
} from "@utils";

const assertion_name = (args: RuntimeValue[], index: number, method: string): string =>
{
    if (args.length <= index) return "";

    check_arg_type(args[index]!, RuntimeValueType.String, method);
    return (args[index]! as StringValue).value;
};

const fail_assertion = (name: string, details: string = ""): never =>
{
    const label = name ? ` => "${name}"` : "";
    const suffix = details ? `: ${details}` : "";

    return throw_exception({
        type:    "Runtime",
        message: `Assertion failed${label}${suffix}`
    });
};

export const test: StructValue = {
    type:       RuntimeValueType.Struct,
    identifier: "test",
    properties: new Map<string, RuntimeValue>(),
    methods:    new Map<string, any>([
        [
            "assert",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, [1, 2], "test::assert");
                          check_arg_type(args[0]!, RuntimeValueType.Boolean, "test::assert");

                          const assertion = args[0]! as BooleanValue;
                          const name = assertion_name(args, 1, "test::assert");

                          if (!assertion.value)
                          {
                              return fail_assertion(name);
                          }

                          return {type: RuntimeValueType.Boolean, value: true} as BooleanValue;
                      }
            } as NativeFunctionValue
        ],
        [
            "assert_eq",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, [2, 3], "test::assert_eq");

                          const actual = args[0]!;
                          const expected = args[1]!;
                          const name = assertion_name(args, 2, "test::assert_eq");

                          if (!is_equal(actual, expected))
                          {
                              return fail_assertion(
                                  name,
                                  `expected ${stringify_value(expected)}, got ${stringify_value(actual)}`
                              );
                          }

                          return {type: RuntimeValueType.Boolean, value: true} as BooleanValue;
                      }
            } as NativeFunctionValue
        ],
        [
            "assert_ne",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, [2, 3], "test::assert_ne");

                          const actual = args[0]!;
                          const expected = args[1]!;
                          const name = assertion_name(args, 2, "test::assert_ne");

                          if (is_equal(actual, expected))
                          {
                              return fail_assertion(
                                  name,
                                  `expected values to differ, both were ${stringify_value(actual)}`
                              );
                          }

                          return {type: RuntimeValueType.Boolean, value: true} as BooleanValue;
                      }
            } as NativeFunctionValue
        ],
        [
            "assert_contains",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, [2, 3], "test::assert_contains");
                          check_arg_type(
                              args[0]!,
                              [
                                  RuntimeValueType.String,
                                  RuntimeValueType.Array,
                                  RuntimeValueType.Set,
                                  RuntimeValueType.Map
                              ],
                              "test::assert_contains"
                          );

                          const container = args[0]!;
                          const value = args[1]!;
                          const name = assertion_name(args, 2, "test::assert_contains");
                          let contains = false;

                          switch (container.type)
                          {
                              case RuntimeValueType.String:
                                  check_arg_type(value, RuntimeValueType.String, "test::assert_contains");
                                  contains = (container as StringValue).value.includes((value as StringValue).value);
                                  break;
                              case RuntimeValueType.Array:
                                  contains = (container as ArrayValue).elements.some(element => is_equal(element, value));
                                  break;
                              case RuntimeValueType.Set:
                                  contains = (container as SetValue).elements.some(element => is_equal(element, value));
                                  break;
                              case RuntimeValueType.Map:
                                  contains = (container as MapValue).elements.some(element => is_equal(element.key, value));
                                  break;
                          }

                          if (!contains)
                          {
                              return fail_assertion(
                                  name,
                                  `expected ${stringify_value(container)} to contain ${stringify_value(value)}`
                              );
                          }

                          return {type: RuntimeValueType.Boolean, value: true} as BooleanValue;
                      }
            } as NativeFunctionValue
        ],
        [
            "assert_throws",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, [1, 2], "test::assert_throws");
                          check_arg_type(
                              args[0]!,
                              [
                                  RuntimeValueType.Function,
                                  RuntimeValueType.Procedure,
                                  RuntimeValueType.NativeFunction
                              ],
                              "test::assert_throws"
                          );

                          const name = assertion_name(args, 1, "test::assert_throws");

                          try
                          {
                              call_fleur_function(args[0] as any, []);
                          }
                          catch (e)
                          {
                              if (e instanceof FleurError)
                              {
                                  return {type: RuntimeValueType.Boolean, value: true} as BooleanValue;
                              }
                              throw e;
                          }

                          return fail_assertion(name, "expected the callable to throw an error");
                      }
            } as NativeFunctionValue
        ],
    ])
};
