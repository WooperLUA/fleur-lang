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
import {
    check_arg_type,
    check_args_length,
    FleurError,
    resolve_runtime_alias,
    resolve_runtime_path,
    throw_exception
} from "@utils";
import {CString, dlopen, JSCallback, suffix, toArrayBuffer} from "bun:ffi";
import {call_callable} from "@runtime";
import * as node_fs from "node:fs";
import * as node_path from "node:path";

type FfiTypeKind = "int" | "float" | "bool" | "ptr" | "cstring" | "void";

const POINTER_SIZE = process.arch.includes("64") ? 8 : 4;

const INTEGER_TYPE_ALIASES: Record<string, string> = {
    "char":                  "char",
    "signed char":           "i8",
    "int8_t":                "i8",
    "i8":                    "i8",
    "unsigned char":         "u8",
    "uint8_t":               "u8",
    "u8":                    "u8",
    "short":                 "i16",
    "short int":             "i16",
    "signed short":          "i16",
    "signed short int":      "i16",
    "int16":                 "i16",
    "int16_t":               "i16",
    "i16":                   "i16",
    "ushort":                "u16",
    "unsigned short":        "u16",
    "unsigned short int":    "u16",
    "uint16":                "u16",
    "uint16_t":              "u16",
    "u16":                   "u16",
    "int":                   "int",
    "signed":                "int",
    "signed int":            "int",
    "int32":                 "i32",
    "int32_t":               "i32",
    "i32":                   "i32",
    "uint":                  "u32",
    "unsigned":              "u32",
    "unsigned int":          "u32",
    "uint32":                "u32",
    "uint32_t":              "u32",
    "u32":                   "u32",
    "long":                  process.platform === "win32" ? "i32" : "i64",
    "long int":              process.platform === "win32" ? "i32" : "i64",
    "signed long":           process.platform === "win32" ? "i32" : "i64",
    "signed long int":       process.platform === "win32" ? "i32" : "i64",
    "unsigned long":         process.platform === "win32" ? "u32" : "u64",
    "unsigned long int":     process.platform === "win32" ? "u32" : "u64",
    "long long":             "i64",
    "long long int":         "i64",
    "signed long long":      "i64",
    "signed long long int":  "i64",
    "int64":                 "i64",
    "int64_t":               "i64",
    "i64":                   "i64",
    "i64_fast":              "i64",
    "intptr_t":              POINTER_SIZE === 8 ? "i64" : "i32",
    "ssize_t":               POINTER_SIZE === 8 ? "i64" : "i32",
    "ptrdiff_t":             POINTER_SIZE === 8 ? "i64" : "i32",
    "unsigned long long":    "u64",
    "unsigned long long int": "u64",
    "uint64":                "u64",
    "uint64_t":              "u64",
    "u64":                   "u64",
    "u64_fast":              "u64",
    "usize":                 POINTER_SIZE === 8 ? "u64" : "u32",
    "size_t":                POINTER_SIZE === 8 ? "u64" : "u32",
    "uintptr_t":             POINTER_SIZE === 8 ? "u64" : "u32",
    "dword":                 "u32",
};

const FLOAT_TYPE_ALIASES: Record<string, string> = {
    "float":  "f32",
    "f32":    "f32",
    "double": "f64",
    "f64":    "f64",
};

const BOOL_TYPE_ALIASES = new Set(["bool", "_bool"]);
const POINTER_TYPE_ALIASES = new Set(["ptr", "pointer"]);
const CSTRING_TYPE_ALIASES = new Set(["cstring", "char*", "char *", "string"]);
const VOID_TYPE_ALIASES = new Set(["void"]);

const SUPPORTED_TYPES = [
    ...Object.keys(INTEGER_TYPE_ALIASES),
    ...Object.keys(FLOAT_TYPE_ALIASES),
    ...BOOL_TYPE_ALIASES,
    ...POINTER_TYPE_ALIASES,
    ...CSTRING_TYPE_ALIASES,
    ...VOID_TYPE_ALIASES,
].join(", ");

const normalize_type_name = (type_name: string): string =>
{
    let normalized = type_name.trim().toLowerCase().replace(/\s+/g, " ");

    normalized = normalized
        .replace(/\b(const|volatile|restrict|register|static|extern)\b/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\s*\*/g, "*");

    if (normalized === "void*") return "ptr";
    if (normalized.endsWith("*") && normalized !== "char*") return "ptr";

    return normalized;
};

const classify_type = (type_name: string, context: string, allow_void: boolean): FfiTypeKind =>
{
    const normalized = normalize_type_name(type_name);

    if (Object.hasOwn(INTEGER_TYPE_ALIASES, normalized)) return "int";
    if (Object.hasOwn(FLOAT_TYPE_ALIASES, normalized)) return "float";
    if (BOOL_TYPE_ALIASES.has(normalized)) return "bool";
    if (POINTER_TYPE_ALIASES.has(normalized)) return "ptr";
    if (CSTRING_TYPE_ALIASES.has(normalized)) return "cstring";
    if (VOID_TYPE_ALIASES.has(normalized))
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

const to_bun_type = (type_name: string): string =>
{
    const normalized = normalize_type_name(type_name);

    if (Object.hasOwn(INTEGER_TYPE_ALIASES, normalized)) return INTEGER_TYPE_ALIASES[normalized]!;
    if (Object.hasOwn(FLOAT_TYPE_ALIASES, normalized)) return FLOAT_TYPE_ALIASES[normalized]!;
    if (BOOL_TYPE_ALIASES.has(normalized)) return "bool";
    if (POINTER_TYPE_ALIASES.has(normalized)) return "ptr";
    if (CSTRING_TYPE_ALIASES.has(normalized)) return "cstring";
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

const LIBC_PATH = process.platform === "win32"
    ? "msvcrt.dll"
    : process.platform === "darwin"
        ? "/usr/lib/libSystem.B.dylib"
        : "libc.so.6";

const LIBC_FALLBACK_PATHS = process.platform === "win32"
    ? [LIBC_PATH, "ucrtbase.dll"]
    : process.platform === "darwin"
        ? [LIBC_PATH, "libSystem.B.dylib"]
        : [LIBC_PATH, "libc.so"];

type RawLibrary = {
    symbols: Record<string, (...args: any[]) => any>;
    close: () => void;
    path: string;
};

const load_raw_library = (
    paths: string[],
    js_symbols: Record<string, any>,
    context: string
): RawLibrary =>
{
    let last_error: any;

    for (const path of paths)
    {
        try
        {
            const library = (dlopen as any)(path, js_symbols);
            return {
                symbols: library.symbols,
                close:   library.close,
                path,
            };
        }
        catch (e: any)
        {
            last_error = e;
        }
    }

    throw_exception({
        type:    "Runtime",
        message: `${context} failed to load library ${paths.map(path => `'${path}'`).join(" or ")}: ${last_error?.message ?? String(last_error)}`,
    });
    throw new Error("unreachable");
};

let allocator_library: RawLibrary | null = null;

const get_allocator_library = (): RawLibrary =>
{
    if (!allocator_library)
    {
        allocator_library = load_raw_library(
            LIBC_FALLBACK_PATHS,
            {
                malloc:  {args: ["u64"], returns: "ptr"},
                calloc:  {args: ["u64", "u64"], returns: "ptr"},
                realloc: {args: ["ptr", "u64"], returns: "ptr"},
                free:    {args: ["ptr"], returns: "void"},
            },
            "ffi allocation",
        );
    }

    return allocator_library;
};

const pointer_result_to_number = (value: any): number =>
{
    if (value === null || value === undefined) return 0;
    if (typeof value === "number") return value;
    if (typeof value === "bigint") return Number(value);

    if (typeof value === "object")
    {
        if (typeof value.ptr === "number") return value.ptr;
        if (typeof value.ptr === "bigint") return Number(value.ptr);
        const numeric = Number(value);
        if (!Number.isNaN(numeric)) return numeric;
    }

    return 0;
};

const check_pointer_arg = (value: RuntimeValue, context: string): number =>
{
    check_arg_type(value, RuntimeValueType.Number, context);
    const pointer = (value as NumberValue).value;

    if (!Number.isInteger(pointer) || pointer < 0)
    {
        throw_exception({
            type:    "Runtime",
            message: `${context} expects a non-negative integer pointer address.`,
        });
    }

    return pointer;
};

const check_non_negative_integer = (value: RuntimeValue, label: string, context: string): number =>
{
    check_arg_type(value, RuntimeValueType.Number, context);
    const number = (value as NumberValue).value;

    if (!Number.isInteger(number) || number < 0)
    {
        throw_exception({
            type:    "Runtime",
            message: `${context} expects ${label} to be a non-negative integer.`,
        });
    }

    return number;
};

const get_memory_view = (pointer: number, offset: number, length: number, context: string): DataView =>
{
    try
    {
        return new DataView(toArrayBuffer(pointer, offset, length));
    }
    catch (e: any)
    {
        throw_exception({
            type:    "Runtime",
            message: `${context} failed: ${e?.message ?? String(e)}`,
        });
        return new DataView(new ArrayBuffer(0));
    }
};

type MemoryTypeDef = {
    size: number;
    validate: (value: number, context: string) => void;
    read: (view: DataView) => number;
    write: (view: DataView, value: number) => void;
};

const validate_integer_range = (min: number, max: number) =>
    (value: number, context: string): void =>
    {
        if (!Number.isInteger(value) || value < min || value > max)
        {
            throw_exception({
                type:    "Runtime",
                message: `${context} expects an integer between ${min} and ${max}, got ${value}.`,
            });
        }
    };

const validate_safe_unsigned = (value: number, context: string): void =>
{
    if (!Number.isSafeInteger(value) || value < 0)
    {
        throw_exception({
            type:    "Runtime",
            message: `${context} expects a non-negative safe integer, got ${value}.`,
        });
    }
};

const validate_safe_signed = (value: number, context: string): void =>
{
    if (!Number.isSafeInteger(value))
    {
        throw_exception({
            type:    "Runtime",
            message: `${context} expects a safe integer, got ${value}.`,
        });
    }
};

const validate_float = (_value: number, _context: string): void => {};

const MEMORY_TYPES: Record<string, MemoryTypeDef> = {
    u8: {
        size:     1,
        validate: validate_integer_range(0, 255),
        read:     view => view.getUint8(0),
        write:    (view, value) => view.setUint8(0, value),
    },
    i8: {
        size:     1,
        validate: validate_integer_range(-128, 127),
        read:     view => view.getInt8(0),
        write:    (view, value) => view.setInt8(0, value),
    },
    u16: {
        size:     2,
        validate: validate_integer_range(0, 65535),
        read:     view => view.getUint16(0, true),
        write:    (view, value) => view.setUint16(0, value, true),
    },
    i16: {
        size:     2,
        validate: validate_integer_range(-32768, 32767),
        read:     view => view.getInt16(0, true),
        write:    (view, value) => view.setInt16(0, value, true),
    },
    u32: {
        size:     4,
        validate: validate_integer_range(0, 4294967295),
        read:     view => view.getUint32(0, true),
        write:    (view, value) => view.setUint32(0, value, true),
    },
    i32: {
        size:     4,
        validate: validate_integer_range(-2147483648, 2147483647),
        read:     view => view.getInt32(0, true),
        write:    (view, value) => view.setInt32(0, value, true),
    },
    u64: {
        size:     8,
        validate: validate_safe_unsigned,
        read:     view => Number(view.getBigUint64(0, true)),
        write:    (view, value) => view.setBigUint64(0, BigInt(value), true),
    },
    i64: {
        size:     8,
        validate: validate_safe_signed,
        read:     view => Number(view.getBigInt64(0, true)),
        write:    (view, value) => view.setBigInt64(0, BigInt(value), true),
    },
    f32: {
        size:     4,
        validate: validate_float,
        read:     view => view.getFloat32(0, true),
        write:    (view, value) => view.setFloat32(0, value, true),
    },
    f64: {
        size:     8,
        validate: validate_float,
        read:     view => view.getFloat64(0, true),
        write:    (view, value) => view.setFloat64(0, value, true),
    },
    ptr: {
        size:     POINTER_SIZE,
        validate: validate_safe_unsigned,
        read:     view => POINTER_SIZE === 8 ? Number(view.getBigUint64(0, true)) : view.getUint32(0, true),
        write:    (view, value) =>
                  {
                      if (POINTER_SIZE === 8) view.setBigUint64(0, BigInt(value), true);
                      else view.setUint32(0, value, true);
                  },
    },
};

const make_memory_reader = (name: string, def: MemoryTypeDef): NativeFunctionValue =>
{
    return {
        type: RuntimeValueType.NativeFunction,
        call: (args: RuntimeValue[]) =>
              {
                  const context = `ffi::${name}`;
                  check_args_length(args, [1, 2], context);
                  const pointer = check_pointer_arg(args[0]!, context);
                  const offset = args.length > 1
                      ? check_non_negative_integer(args[1]!, "offset", context)
                      : 0;

                  try
                  {
                      const view = get_memory_view(pointer, offset, def.size, context);
                      return {type: RuntimeValueType.Number, value: def.read(view)} as NumberValue;
                  }
                  catch (e: any)
                  {
                      if (e instanceof FleurError) throw e;
                      throw_exception({
                          type:    "Runtime",
                          message: `${context} failed: ${e?.message ?? String(e)}`,
                      });
                      return null_value() as any;
                  }
              },
    } as NativeFunctionValue;
};

const make_memory_writer = (
    name: string,
    def: MemoryTypeDef,
    pointer_value: boolean = false
): NativeFunctionValue =>
{
    return {
        type: RuntimeValueType.NativeFunction,
        call: (args: RuntimeValue[]) =>
              {
                  const context = `ffi::${name}`;
                  check_args_length(args, [2, 3], context);
                  const pointer = check_pointer_arg(args[0]!, context);

                  let value: number;
                  if (pointer_value && args[1]!.type === RuntimeValueType.Null)
                  {
                      value = 0;
                  }
                  else if (pointer_value)
                  {
                      value = check_pointer_arg(args[1]!, context);
                      validate_safe_unsigned(value, context);
                  }
                  else
                  {
                      check_arg_type(args[1]!, RuntimeValueType.Number, context);
                      value = (args[1] as NumberValue).value;
                      def.validate(value, context);
                  }

                  const offset = args.length > 2
                      ? check_non_negative_integer(args[2]!, "offset", context)
                      : 0;

                  try
                  {
                      const view = get_memory_view(pointer, offset, def.size, context);
                      def.write(view, value);
                      return null_value();
                  }
                  catch (e: any)
                  {
                      if (e instanceof FleurError) throw e;
                      throw_exception({
                          type:    "Runtime",
                          message: `${context} failed: ${e?.message ?? String(e)}`,
                      });
                      return null_value();
                  }
              },
    } as NativeFunctionValue;
};

const resolve_library_path = (source: string): string =>
{
    const aliased_path = resolve_runtime_alias(source);
    if (aliased_path) return aliased_path;

    if (node_path.isAbsolute(source)) return source;

    const has_separator = source.includes("/") || source.includes("\\");
    if (has_separator || source === "." || source === "..")
    {
        return resolve_runtime_path(source);
    }

    // Leave bare names that are not local files for the operating system's
    // dynamic library loader.
    const local_path = resolve_runtime_path(source);
    if (node_fs.existsSync(local_path)) return local_path;

    return source;
};

const open_library = (paths: string | string[], symbols: RuntimeValue, context: string): StructValue =>
{
    const parsed_symbols = parse_symbols(symbols, context);

    const js_symbols: Record<string, any> = {};
    for (const def of parsed_symbols)
    {
        js_symbols[def.name] = {
            args:    def.args.map(arg => to_bun_type(arg.type)),
            returns: to_bun_type(def.returns),
        };
    }

    const library = load_raw_library(Array.isArray(paths) ? paths : [paths], js_symbols, context);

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
            ["path", {type: RuntimeValueType.String, value: library.path} as StringValue],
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

const convenience_methods: [string, NativeFunctionValue][] = [
    ...Object.entries(MEMORY_TYPES).map(([type_name, def]): [string, NativeFunctionValue] =>
        [`read_${type_name}`, make_memory_reader(`read_${type_name}`, def)]),
    ...Object.entries(MEMORY_TYPES).map(([type_name, def]): [string, NativeFunctionValue] =>
        [`write_${type_name}`, make_memory_writer(`write_${type_name}`, def, type_name === "ptr")]),
    [
        "alloc",
        {
            type: RuntimeValueType.NativeFunction,
            call: (args: RuntimeValue[]) =>
                  {
                      const context = "ffi::alloc";
                      check_args_length(args, 1, context);
                      const size = check_non_negative_integer(args[0]!, "size", context);

                      try
                      {
                          const pointer = pointer_result_to_number(get_allocator_library().symbols.malloc!(size));
                          return {type: RuntimeValueType.Number, value: pointer} as NumberValue;
                      }
                      catch (e: any)
                      {
                          if (e instanceof FleurError) throw e;
                          throw_exception({
                              type:    "Runtime",
                              message: `${context} failed: ${e?.message ?? String(e)}`,
                          });
                          return null_value() as any;
                      }
                  },
        } as NativeFunctionValue,
    ],
    [
        "calloc",
        {
            type: RuntimeValueType.NativeFunction,
            call: (args: RuntimeValue[]) =>
                  {
                      const context = "ffi::calloc";
                      check_args_length(args, 2, context);
                      const count = check_non_negative_integer(args[0]!, "count", context);
                      const size = check_non_negative_integer(args[1]!, "size", context);

                      try
                      {
                          const pointer = pointer_result_to_number(get_allocator_library().symbols.calloc!(count, size));
                          return {type: RuntimeValueType.Number, value: pointer} as NumberValue;
                      }
                      catch (e: any)
                      {
                          if (e instanceof FleurError) throw e;
                          throw_exception({
                              type:    "Runtime",
                              message: `${context} failed: ${e?.message ?? String(e)}`,
                          });
                          return null_value() as any;
                      }
                  },
        } as NativeFunctionValue,
    ],
    [
        "realloc",
        {
            type: RuntimeValueType.NativeFunction,
            call: (args: RuntimeValue[]) =>
                  {
                      const context = "ffi::realloc";
                      check_args_length(args, 2, context);
                      const pointer = args[0]!.type === RuntimeValueType.Null
                          ? 0
                          : check_pointer_arg(args[0]!, context);
                      const size = check_non_negative_integer(args[1]!, "size", context);

                      try
                      {
                          const resized = pointer_result_to_number(get_allocator_library().symbols.realloc!(pointer, size));
                          return {type: RuntimeValueType.Number, value: resized} as NumberValue;
                      }
                      catch (e: any)
                      {
                          if (e instanceof FleurError) throw e;
                          throw_exception({
                              type:    "Runtime",
                              message: `${context} failed: ${e?.message ?? String(e)}`,
                          });
                          return null_value() as any;
                      }
                  },
        } as NativeFunctionValue,
    ],
    [
        "free",
        {
            type: RuntimeValueType.NativeFunction,
            call: (args: RuntimeValue[]) =>
                  {
                      const context = "ffi::free";
                      check_args_length(args, 1, context);

                      if (args[0]!.type === RuntimeValueType.Null) return null_value();
                      const pointer = check_pointer_arg(args[0]!, context);
                      if (pointer === 0) return null_value();

                      try
                      {
                          get_allocator_library().symbols.free!(pointer);
                      }
                      catch (e: any)
                      {
                          if (e instanceof FleurError) throw e;
                          throw_exception({
                              type:    "Runtime",
                              message: `${context} failed: ${e?.message ?? String(e)}`,
                          });
                      }

                      return null_value();
                  },
        } as NativeFunctionValue,
    ],
    [
        "alloc_string",
        {
            type: RuntimeValueType.NativeFunction,
            call: (args: RuntimeValue[]) =>
                  {
                      const context = "ffi::alloc_string";
                      check_args_length(args, 1, context);
                      check_arg_type(args[0]!, RuntimeValueType.String, context);

                      const bytes = new TextEncoder().encode((args[0] as StringValue).value);
                      const library = get_allocator_library();
                      let pointer = 0;

                      try
                      {
                          pointer = pointer_result_to_number(library.symbols.malloc!(bytes.length + 1));
                      }
                      catch (e: any)
                      {
                          if (e instanceof FleurError) throw e;
                          throw_exception({
                              type:    "Runtime",
                              message: `${context} failed: ${e?.message ?? String(e)}`,
                          });
                      }

                      if (pointer === 0)
                      {
                          throw_exception({
                              type:    "Runtime",
                              message: `${context} failed to allocate memory.`,
                          });
                      }

                      try
                      {
                          const target = new Uint8Array(toArrayBuffer(pointer, 0, bytes.length + 1));
                          target.set(bytes);
                          target[bytes.length] = 0;
                          return {type: RuntimeValueType.Number, value: pointer} as NumberValue;
                      }
                      catch (e: any)
                      {
                          try
                          {
                              library.symbols.free!(pointer);
                          }
                          catch
                          {
                              // Ignore cleanup errors.
                          }

                          if (e instanceof FleurError) throw e;
                          throw_exception({
                              type:    "Runtime",
                              message: `${context} failed: ${e?.message ?? String(e)}`,
                          });
                          return null_value() as any;
                      }
                  },
        } as NativeFunctionValue,
    ],
    [
        "write_string",
        {
            type: RuntimeValueType.NativeFunction,
            call: (args: RuntimeValue[]) =>
                  {
                      const context = "ffi::write_string";
                      check_args_length(args, [2, 3], context);
                      const pointer = check_pointer_arg(args[0]!, context);
                      check_arg_type(args[1]!, RuntimeValueType.String, context);
                      const offset = args.length > 2
                          ? check_non_negative_integer(args[2]!, "offset", context)
                          : 0;
                      const bytes = new TextEncoder().encode((args[1] as StringValue).value);

                      try
                      {
                          const target = new Uint8Array(toArrayBuffer(pointer, offset, bytes.length + 1));
                          target.set(bytes);
                          target[bytes.length] = 0;
                          return null_value();
                      }
                      catch (e: any)
                      {
                          if (e instanceof FleurError) throw e;
                          throw_exception({
                              type:    "Runtime",
                              message: `${context} failed: ${e?.message ?? String(e)}`,
                          });
                          return null_value();
                      }
                  },
        } as NativeFunctionValue,
    ],
];

export const ffi: StructValue = {
    type:       RuntimeValueType.Struct,
    identifier: "ffi",
    properties: new Map<string, RuntimeValue>([
        ["suffix", {type: RuntimeValueType.String, value: suffix} as StringValue],
        ["pointer_size", {type: RuntimeValueType.Number, value: POINTER_SIZE} as NumberValue],
        ["libc", {type: RuntimeValueType.String, value: LIBC_PATH} as StringValue],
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
                          const path = resolve_library_path((args[0] as StringValue).value);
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
                                      args:    def.args.map(arg_def => to_bun_type(arg_def.type)),
                                      returns: to_bun_type(def.returns),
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
                          check_args_length(args, [2, 3], "ffi::read_bytes");
                          const pointer = check_pointer_arg(args[0]!, "ffi::read_bytes");
                          const length = check_non_negative_integer(args[1]!, "length", "ffi::read_bytes");
                          const offset = args.length > 2
                              ? check_non_negative_integer(args[2]!, "offset", "ffi::read_bytes")
                              : 0;

                          if (length === 0)
                          {
                              return {type: RuntimeValueType.Array, elements: []} as ArrayValue;
                          }

                          try
                          {
                              const bytes = new Uint8Array(toArrayBuffer(pointer, offset, length));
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
                          check_args_length(args, [2, 3], "ffi::write_bytes");
                          const pointer = check_pointer_arg(args[0]!, "ffi::write_bytes");
                          check_arg_type(args[1]!, RuntimeValueType.Array, "ffi::write_bytes");
                          const offset = args.length > 2
                              ? check_non_negative_integer(args[2]!, "offset", "ffi::write_bytes")
                              : 0;

                          const bytes = array_to_bytes(args[1] as ArrayValue, "ffi::write_bytes");
                          if (bytes.length === 0)
                          {
                              return null_value();
                          }

                          try
                          {
                              const target = new Uint8Array(toArrayBuffer(pointer, offset, bytes.length));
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
        ...convenience_methods,
    ]),
};
