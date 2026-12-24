import {
    type ArrayValue,
    type BooleanValue,
    type FunctionValue,
    type MapValue,
    type NativeFunctionValue,
    type NullValue,
    type NumberValue,
    type ProcedureValue,
    type RuntimeValue,
    RuntimeValueType,
    type StringValue,
    type StructValue,
} from "@types";
import {check_arg_type, check_args_length, resolve_runtime_path, throw_exception} from "@utils";
import {CString, dlopen, JSCallback, suffix, toArrayBuffer} from "bun:ffi";
import {call_callable} from "@runtime";

type FfiTypeKind = "int" | "float" | "bool" | "ptr" | "cstring" | "void";

const INTEGER_TYPES = new Set([
    "char",
    "int8_t", "i8",
    "uint8_t", "u8",
    "int16_t", "i16",
    "uint16_t", "u16",
    "int32_t", "i32", "int",
    "uint32_t", "u32",
    "int64_t", "i64",
    "uint64_t", "u64", "usize",
    "i64_fast", "u64_fast",
]);

const FLOAT_TYPES = new Set(["float", "f32", "double", "f64"]);
const BOOL_TYPES = new Set(["bool"]);
const POINTER_TYPES = new Set(["ptr", "pointer"]);
const CSTRING_TYPES = new Set(["cstring"]);
const VOID_TYPES = new Set(["void"]);

const SUPPORTED_TYPES = [
    ...INTEGER_TYPES,
    ...FLOAT_TYPES,
    ...BOOL_TYPES,
    ...POINTER_TYPES,
    ...CSTRING_TYPES,
    ...VOID_TYPES,
].join(", ");

const classify_type = (type_name: string, context: string, allow_void: boolean): FfiTypeKind =>
{
    if (INTEGER_TYPES.has(type_name)) return "int";
    if (FLOAT_TYPES.has(type_name)) return "float";
    if (BOOL_TYPES.has(type_name)) return "bool";
    if (POINTER_TYPES.has(type_name)) return "ptr";
    if (CSTRING_TYPES.has(type_name)) return "cstring";
    if (VOID_TYPES.has(type_name))
    {
        if (allow_void) return "void";
        throw_exception({
            type:    "Runtime",
            message: `${context} cannot use FFI type 'void' as an argument type.`,
        });
    }

    throw_exception({
        type:    "Runtime",
        message: `${context} has unsupported FFI type '${type_name}'. Supported types: ${SUPPORTED_TYPES}.`,
    });
    return "void";
};

type ParsedArg = {
    type: string;
    kind: FfiTypeKind;
};

type ParsedSymbol = {
    name: string;
    args: ParsedArg[];
    returns: string;
    returns_kind: FfiTypeKind;
};

type LibraryState = {
    close: () => void;
    is_closed: () => boolean;
};

const library_states = new WeakMap<StructValue, LibraryState>();

type CallbackState = {
    callback: JSCallback;
    handler: RuntimeValue;
};

const callback_states = new Map<number, CallbackState>();

const null_value = (): NullValue => ({type: RuntimeValueType.Null, value: null});

const get_entries = (value: RuntimeValue, context: string): [string, RuntimeValue][] =>
{
    if (value.type === RuntimeValueType.Map)
    {
        const map = value as MapValue;
        return map.elements.map(el =>
        {
            if (el.key.type !== RuntimeValueType.String)
            {
                throw_exception({
                    type:    "Runtime",
                    message: `${context} expects string keys, got ${el.key.type}.`,
                });
            }

            return [(el.key as StringValue).value, el.value];
        });
    }

    if (value.type === RuntimeValueType.Struct)
    {
        return [...(value as StructValue).properties.entries()];
    }

    throw_exception({
        type:    "Runtime",
        message: `${context} expects a Map or Struct, got ${value.type}.`,
    });
    return [];
};

const parse_signature = (raw_signature: string, def_context: string): Omit<ParsedSymbol, "name"> =>
{
    const signature = raw_signature.trim();
    const open_paren = signature.indexOf("(");

    if (open_paren <= 0 || !signature.endsWith(")"))
    {
        throw_exception({
            type:    "Runtime",
            message: `${def_context} has invalid signature '${signature}'. Expected "return_type(arg1, arg2)".`,
        });
    }

    const returns = signature.slice(0, open_paren).trim();
    const args_part = signature.slice(open_paren + 1, -1).trim();

    if (returns.length === 0 || args_part.includes("(") || args_part.includes(")"))
    {
        throw_exception({
            type:    "Runtime",
            message: `${def_context} has invalid signature '${signature}'. Expected "return_type(arg1, arg2)".`,
        });
    }

    const returns_kind = classify_type(returns, `${def_context} return type`, true);
    const args: ParsedArg[] = [];

    if (args_part.length > 0)
    {
        const raw_args = args_part.split(",");
        for (let i = 0; i < raw_args.length; i++)
        {
            const type_name = raw_args[i]!.trim();
            if (type_name.length === 0)
            {
                throw_exception({
                    type:    "Runtime",
                    message: `${def_context} has an empty argument type in signature '${signature}'.`,
                });
            }

            args.push({
                type: type_name,
                kind: classify_type(type_name, `${def_context} argument ${i + 1}`, false),
            });
        }
    }

    return {args, returns, returns_kind};
};

const parse_symbols = (symbols: RuntimeValue, context: string): ParsedSymbol[] =>
{
    const entries = get_entries(symbols, `${context} symbols`);
    const parsed: ParsedSymbol[] = [];

    for (const [name, value] of entries)
    {
        const def_context = `${context} symbol '${name}'`;

        if (value.type !== RuntimeValueType.String)
        {
            throw_exception({
                type:    "Runtime",
                message: `${def_context} expects a signature String like "int(int)", got ${value.type}.`,
            });
        }

        parsed.push({
            name,
            ...parse_signature((value as StringValue).value, def_context),
        });
    }

    return parsed;
};

const array_to_bytes = (value: ArrayValue, context: string, null_terminate: boolean = false): Uint8Array =>
{
    const bytes = new Uint8Array(value.elements.length + (null_terminate ? 1 : 0));

    for (let i = 0; i < value.elements.length; i++)
    {
        const element = value.elements[i]!;
        if (element.type !== RuntimeValueType.Number)
        {
            throw_exception({
                type:    "Runtime",
                message: `${context} expects an array of numbers for pointer bytes, got ${element.type} at index ${i}.`,
            });
        }

        const byte = (element as NumberValue).value;
        if (!Number.isInteger(byte) || byte < 0 || byte > 255)
        {
            throw_exception({
                type:    "Runtime",
                message: `${context} expects byte values between 0 and 255, got ${byte} at index ${i}.`,
            });
        }

        bytes[i] = byte;
    }

    if (null_terminate)
    {
        bytes[value.elements.length] = 0;
    }

    return bytes;
};

const fleur_arg_to_ffi = (arg: RuntimeValue, arg_def: ParsedArg, context: string): any =>
{
    switch (arg_def.kind)
    {
        case "int":
        case "float":
            if (arg.type !== RuntimeValueType.Number)
            {
                throw_exception({
                    type:    "Runtime",
                    message: `${context} expects a Number for C type '${arg_def.type}', got ${arg.type}.`,
                });
            }
            return (arg as NumberValue).value;

        case "bool":
            if (arg.type !== RuntimeValueType.Boolean)
            {
                throw_exception({
                    type:    "Runtime",
                    message: `${context} expects a Boolean for C type 'bool', got ${arg.type}.`,
                });
            }
            return (arg as BooleanValue).value;

        case "cstring":
            if (arg.type === RuntimeValueType.String) return (arg as StringValue).value;
            if (arg.type === RuntimeValueType.Null) return null;
            if (arg.type === RuntimeValueType.Number) return (arg as NumberValue).value;
            if (arg.type === RuntimeValueType.Array)
            {
                return array_to_bytes(arg as ArrayValue, context, true);
            }

            throw_exception({
                type:    "Runtime",
                message: `${context} expects a String, Number pointer, byte Array, or Null for C type 'cstring', got ${arg.type}.`,
            });
            return null;

        case "ptr":
            if (arg.type === RuntimeValueType.Null) return null;
            if (arg.type === RuntimeValueType.String)
            {
                return new TextEncoder().encode((arg as StringValue).value + "\0");
            }
            if (arg.type === RuntimeValueType.Number)
            {
                const address = (arg as NumberValue).value;
                if (!Number.isInteger(address) || address < 0)
                {
                    throw_exception({
                        type:    "Runtime",
                        message: `${context} expects a non-negative integer pointer address.`,
                    });
                }
                return address;
            }
            if (arg.type === RuntimeValueType.Array)
            {
                return array_to_bytes(arg as ArrayValue, context, false);
            }

            throw_exception({
                type:    "Runtime",
                message: `${context} expects a Number pointer, String, byte Array, or Null for C type '${arg_def.type}', got ${arg.type}.`,
            });
            return null;

        case "void":
            throw_exception({
                type:    "Runtime",
                message: `${context} cannot pass a value for C type 'void'.`,
            });
            return null;
    }
};

const ffi_result_to_fleur = (value: any, kind: FfiTypeKind): RuntimeValue =>
{
    if (value === null || value === undefined)
    {
        return null_value();
    }

    if (typeof value === "bigint")
    {
        return {type: RuntimeValueType.Number, value: Number(value)} as NumberValue;
    }

    if (typeof value === "number")
    {
        return {type: RuntimeValueType.Number, value} as NumberValue;
    }

    if (typeof value === "boolean")
    {
        return {type: RuntimeValueType.Boolean, value} as BooleanValue;
    }

    if (typeof value === "string")
    {
        return {type: RuntimeValueType.String, value} as StringValue;
    }

    if (kind === "ptr" && typeof value === "object")
    {
        const pointer = Number(value);
        if (!Number.isNaN(pointer))
        {
            return {type: RuntimeValueType.Number, value: pointer} as NumberValue;
        }
    }

    return null_value();
};

const callback_arg_to_number = (value: any): number =>
{
    if (typeof value === "number") return value;
    if (typeof value === "bigint") return Number(value);
    if (value && typeof value === "object")
    {
        if (typeof value.ptr === "number") return value.ptr;
        if (typeof value.ptr === "bigint") return Number(value.ptr);
    }
    return Number(value);
};

const callback_arg_to_fleur = (value: any, kind: FfiTypeKind): RuntimeValue =>
{
    switch (kind)
    {
        case "int":
        case "float":
            return {type: RuntimeValueType.Number, value: callback_arg_to_number(value ?? 0)} as NumberValue;
        case "bool":
            return {type: RuntimeValueType.Boolean, value: Boolean(value)} as BooleanValue;
        case "ptr":
            if (value === null || value === undefined) return null_value();
            return {type: RuntimeValueType.Number, value: callback_arg_to_number(value)} as NumberValue;
        case "cstring":
            if (value === null || value === undefined) return null_value();
            if (typeof value === "string") return {type: RuntimeValueType.String, value} as StringValue;
            try
            {
                return {type: RuntimeValueType.String, value: new CString(value)} as StringValue;
            }
            catch
            {
                return null_value();
            }
        case "void":
            return null_value();
    }
    return null_value();
};

const callback_return_to_ffi = (value: RuntimeValue, kind: FfiTypeKind, context: string): any =>
{
    switch (kind)
    {
        case "void":
            return undefined;
        case "int":
        case "float":
            if (value.type === RuntimeValueType.Number) return (value as NumberValue).value;
            if (value.type === RuntimeValueType.Null) return 0;
            throw_exception({
                type:    "Runtime",
                message: `${context} expects the callback to return a Number, got ${value.type}.`,
            });
            return 0;
        case "bool":
            if (value.type === RuntimeValueType.Boolean) return (value as BooleanValue).value;
            if (value.type === RuntimeValueType.Null) return false;
            throw_exception({
                type:    "Runtime",
                message: `${context} expects the callback to return a Boolean, got ${value.type}.`,
            });
            return false;
        case "ptr":
            if (value.type === RuntimeValueType.Null) return null;
            if (value.type === RuntimeValueType.Number) return (value as NumberValue).value;
            if (value.type === RuntimeValueType.String)
            {
                return new TextEncoder().encode((value as StringValue).value + "\0");
            }
            if (value.type === RuntimeValueType.Array)
            {
                return array_to_bytes(value as ArrayValue, context, false);
            }
            throw_exception({
                type:    "Runtime",
                message: `${context} expects the callback to return a Number pointer, String, byte Array, or Null, got ${value.type}.`,
            });
            return null;
        case "cstring":
            throw_exception({
                type:    "Runtime",
                message: `${context} does not support callbacks that return 'cstring'.`,
            });
            return null;
    }
    return undefined;
};

const make_symbol_function = (
    native_symbols: Record<string, (...args: any[]) => any>,
    def: ParsedSymbol,
    is_closed: () => boolean,
    context: string,
): NativeFunctionValue =>
{
    return {
        type: RuntimeValueType.NativeFunction,
        call: (args: RuntimeValue[]) =>
              {
                  if (is_closed())
                  {
                      throw_exception({
                          type:    "Runtime",
                          message: `${context} cannot be called because its library has been closed.`,
                      });
                  }

                  if (args.length !== def.args.length)
                  {
                      throw_exception({
                          type:    "Runtime",
                          message: `${context} expects exactly ${def.args.length} argument(s), got ${args.length}.`,
                      });
                  }

                  const converted_args = def.args.map((arg_def, i) =>
                      fleur_arg_to_ffi(args[i]!, arg_def, `${context} argument ${i + 1}`));

                  try
                  {
                      const result = native_symbols[def.name]!(...converted_args);
                      return ffi_result_to_fleur(result, def.returns_kind);
                  }
                  catch (e: any)
                  {
                      if (e?.name === "FleurError") throw e;

                      throw_exception({
                          type:    "Runtime",
                          message: `${context} failed: ${e?.message ?? String(e)}`,
                      });
                      return null_value();
                  }
              },
    } as NativeFunctionValue;
};

const open_library = (path: string, symbols: RuntimeValue, context: string): StructValue =>
{
    const parsed_symbols = parse_symbols(symbols, context);

    const js_symbols: Record<string, any> = {};
    for (const def of parsed_symbols)
    {
        js_symbols[def.name] = {
            args:    def.args.map(arg => arg.type),
            returns: def.returns,
        };
    }

    let library: {
        symbols: Record<string, (...args: any[]) => any>;
        close: () => void;
    };

    try
    {
        library = (dlopen as any)(path, js_symbols);
    }
    catch (e: any)
    {
        throw_exception({
            type:    "Runtime",
            message: `${context} failed to load library '${path}': ${e?.message ?? String(e)}`,
        });
        return null_value() as any;
    }

    let closed = false;
    const is_closed = () => closed;

    const symbol_methods = new Map<string, any>();
    for (const def of parsed_symbols)
    {
        const symbol_context = `${context} symbol '${def.name}'`;
        symbol_methods.set(def.name, make_symbol_function(library.symbols, def, is_closed, symbol_context));
    }

    const handle: StructValue = {
        type:         RuntimeValueType.Struct,
        identifier:   "ffi_library",
        properties:   new Map<string, RuntimeValue>([
            ["path", {type: RuntimeValueType.String, value: path} as StringValue],
        ]),
        methods:      symbol_methods as any,
        is_immutable: true,
    };

    library_states.set(handle, {
        close: () =>
        {
            if (closed) return;
            closed = true;

            try
            {
                library.close();
            }
            catch (e: any)
            {
                throw_exception({
                    type:    "Runtime",
                    message: `ffi::close failed: ${e?.message ?? String(e)}`,
                });
            }
        },
        is_closed,
    });

    return handle;
};

export const ffi: StructValue = {
    type:       RuntimeValueType.Struct,
    identifier: "ffi",
    properties: new Map<string, RuntimeValue>([
        ["suffix", {type: RuntimeValueType.String, value: suffix} as StringValue],
    ]),
    methods:    new Map<string, any>([
        [
            "open",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "ffi::open");
                          check_arg_type(args[0]!, RuntimeValueType.String, "ffi::open");
                          const path = resolve_runtime_path((args[0] as StringValue).value);
                          return open_library(path, args[1]!, "ffi::open");
                      },
            } as NativeFunctionValue,
        ],
        [
            "callback",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "ffi::callback");
                          const handler = args[0]!;
                          if (
                              handler.type !== RuntimeValueType.Function &&
                              handler.type !== RuntimeValueType.Procedure &&
                              handler.type !== RuntimeValueType.NativeFunction
                          )
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `ffi::callback expects a function or procedure as its first argument, got ${handler.type}.`,
                              });
                          }
                          check_arg_type(args[1]!, RuntimeValueType.String, "ffi::callback");

                          const signature = (args[1] as StringValue).value;
                          const def = parse_signature(signature, "ffi::callback");
                          const context = `ffi::callback(${signature.trim()})`;

                          if (def.returns_kind === "cstring")
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `${context} does not support 'cstring' return types.`,
                              });
                          }

                          const handler_param_count =
                              handler.type === RuntimeValueType.Function ||
                              handler.type === RuntimeValueType.Procedure
                                  ? (handler as FunctionValue | ProcedureValue).parameters.length
                                  : null;

                          let js_callback: JSCallback;
                          try
                          {
                              js_callback = new JSCallback(
                                  (...callback_args: any[]) =>
                                  {
                                      let fleur_args = def.args.map((arg_def, i) =>
                                          callback_arg_to_fleur(callback_args[i], arg_def.kind));
                                      if (handler_param_count !== null && fleur_args.length > handler_param_count)
                                      {
                                          fleur_args = fleur_args.slice(0, handler_param_count);
                                      }
                                      const result = call_callable(handler, fleur_args);
                                      return callback_return_to_ffi(result, def.returns_kind, context);
                                  },
                                  {
                                      args:    def.args.map(arg_def => arg_def.type),
                                      returns: def.returns,
                                  } as any,
                              );
                          }
                          catch (e: any)
                          {
                              if (e?.name === "FleurError") throw e;
                              throw_exception({
                                  type:    "Runtime",
                                  message: `${context} failed: ${e?.message ?? String(e)}`,
                              });
                              return null_value();
                          }

                          if (js_callback.ptr === null)
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `${context} failed to create a native callback pointer.`,
                              });
                              return null_value();
                          }

                          const address = Number(js_callback.ptr);
                          callback_states.set(address, {callback: js_callback, handler});
                          return {type: RuntimeValueType.Number, value: address} as NumberValue;
                      },
            } as NativeFunctionValue,
        ],
        [
            "close_callback",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "ffi::close_callback");
                          check_arg_type(args[0]!, RuntimeValueType.Number, "ffi::close_callback");

                          const address = (args[0] as NumberValue).value;
                          const state = callback_states.get(address);
                          if (!state)
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: "ffi::close_callback expects a pointer returned by ffi::callback.",
                              });
                              return null_value();
                          }

                          state.callback.close();
                          callback_states.delete(address);
                          return null_value();
                      },
            } as NativeFunctionValue,
        ],
        [
            "close",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "ffi::close");
                          check_arg_type(args[0]!, RuntimeValueType.Struct, "ffi::close");

                          const state = library_states.get(args[0] as StructValue);
                          if (!state)
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `ffi::close expects a library returned by ffi::open.`,
                              });
                              return null_value();
                          }

                          state.close();
                          return null_value();
                      },
            } as NativeFunctionValue,
        ],
        [
            "read_bytes",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "ffi::read_bytes");
                          check_arg_type(args[0]!, RuntimeValueType.Number, "ffi::read_bytes");
                          check_arg_type(args[1]!, RuntimeValueType.Number, "ffi::read_bytes");

                          const pointer = (args[0] as NumberValue).value;
                          const length = (args[1] as NumberValue).value;

                          if (!Number.isInteger(pointer) || pointer < 0)
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `ffi::read_bytes expects a non-negative integer pointer address.`,
                              });
                          }

                          if (!Number.isInteger(length) || length < 0)
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `ffi::read_bytes expects a non-negative integer length.`,
                              });
                          }

                          if (length === 0)
                          {
                              return {type: RuntimeValueType.Array, elements: []} as ArrayValue;
                          }

                          try
                          {
                              const bytes = new Uint8Array(toArrayBuffer(pointer, 0, length));
                              return {
                                  type:     RuntimeValueType.Array,
                                  elements: Array.from(bytes).map(byte => ({
                                      type:  RuntimeValueType.Number,
                                      value: byte,
                                  })),
                              } as ArrayValue;
                          }
                          catch (e: any)
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `ffi::read_bytes failed: ${e?.message ?? String(e)}`,
                              });
                              return null_value();
                          }
                      },
            } as NativeFunctionValue,
        ],
        [
            "write_bytes",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "ffi::write_bytes");
                          check_arg_type(args[0]!, RuntimeValueType.Number, "ffi::write_bytes");
                          check_arg_type(args[1]!, RuntimeValueType.Array, "ffi::write_bytes");

                          const pointer = (args[0] as NumberValue).value;
                          if (!Number.isInteger(pointer) || pointer < 0)
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `ffi::write_bytes expects a non-negative integer pointer address.`,
                              });
                          }

                          const bytes = array_to_bytes(args[1] as ArrayValue, "ffi::write_bytes");
                          if (bytes.length === 0)
                          {
                              return null_value();
                          }

                          try
                          {
                              const target = new Uint8Array(toArrayBuffer(pointer, 0, bytes.length));
                              target.set(bytes);
                              return null_value();
                          }
                          catch (e: any)
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `ffi::write_bytes failed: ${e?.message ?? String(e)}`,
                              });
                              return null_value();
                          }
                      },
            } as NativeFunctionValue,
        ],
        [
            "read_string",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, [1, 2], "ffi::read_string");
                          check_arg_type(args[0]!, RuntimeValueType.Number, "ffi::read_string");

                          const pointer = (args[0] as NumberValue).value;
                          if (!Number.isInteger(pointer) || pointer < 0)
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `ffi::read_string expects a non-negative integer pointer address.`,
                              });
                          }

                          let length: number | undefined;
                          if (args.length === 2)
                          {
                              check_arg_type(args[1]!, RuntimeValueType.Number, "ffi::read_string");
                              length = (args[1] as NumberValue).value;
                              if (!Number.isInteger(length) || length < 0)
                              {
                                  throw_exception({
                                      type:    "Runtime",
                                      message: `ffi::read_string expects a non-negative integer length.`,
                                  });
                              }
                          }

                          try
                          {
                              const value = length === undefined
                                  ? new CString(pointer)
                                  : new CString(pointer, 0, length);
                              return {type: RuntimeValueType.String, value} as StringValue;
                          }
                          catch (e: any)
                          {
                              throw_exception({
                                  type:    "Runtime",
                                  message: `ffi::read_string failed: ${e?.message ?? String(e)}`,
                              });
                              return null_value();
                          }
                      },
            } as NativeFunctionValue,
        ],
    ]),
};
