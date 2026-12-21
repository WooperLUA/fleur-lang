---
title: FFI Module
description: Reference for the fleur ffi module.
---

Call functions from native C libraries.

## Properties

| Member   | Description                                                                 |
|:---------|:----------------------------------------------------------------------------|
| `suffix` | Platform-specific dynamic library extension without the leading dot (`dll`, `so`, or `dylib`). |

## Methods

| Member                      | Return Type | Description                                                                                 |
|:----------------------------|:------------|:--------------------------------------------------------------------------------------------|
| `open(path, signatures)`    | `Struct`    | Loads the native library at `path`. `signatures` maps symbol names to C-style signatures.   |
| `close(lib)`                | `Null`      | Closes a library returned by `ffi::open`. Safe to call more than once.                       |
| `callback(fn, signature)`   | `Number`    | Wraps a Fleur function or procedure as a C function pointer with the given signature.        |
| `close_callback(ptr)`       | `Null`      | Releases a callback created by `ffi::callback`. Do not use the pointer afterwards.            |
| `read_string(ptr, length?)` | `String`    | Reads a UTF-8 C string from the memory address `ptr`.                                       |
| `read_bytes(ptr, length)`   | `Array`     | Reads `length` bytes from the memory address `ptr` and returns them as numbers.              |
| `write_bytes(ptr, bytes)`   | `Null`      | Writes an array of byte values to the memory address `ptr`.                                 |

### Signatures

Each entry in `signatures` is a string in the form `"return_type(arg1, arg2, ...)"`. For example:

```flr
const lib = ffi::open("msvcrt.dll", {
    "abs":    "int(int)",
    "strlen": "u64(cstring)",
    "free":   "void(ptr)"
});
```

Bound functions are called directly on the returned library:

```flr
io::print(lib::abs(-42));        // 42
io::print(lib::strlen("hello")); // 5
ffi::close(lib);
```

### Supported Types

| Category | Type Names |
|:---------|:-----------|
| Integer  | `char`, `int8_t`/`i8`, `uint8_t`/`u8`, `int16_t`/`i16`, `uint16_t`/`u16`, `int32_t`/`i32`/`int`, `uint32_t`/`u32`, `int64_t`/`i64`, `uint64_t`/`u64`/`usize`, `i64_fast`, `u64_fast` |
| Float    | `float`/`f32`, `double`/`f64` |
| Boolean  | `bool` |
| Pointer  | `ptr`, `pointer` |
| String   | `cstring` |
| Void     | `void` (return type only) |

Integer and float arguments take a `Number`, and boolean arguments take a `Boolean`. Pointer and `cstring` arguments accept a `Number` address, a `String` (encoded as UTF-8 and null-terminated), an `Array` of bytes, or `null`. Pointer results are returned as `Number` values.

:::note
Fleur has no separate pointer or 64-bit integer type, so both are represented as `Number`. Integer values beyond the safe range (`2^53 - 1`) may lose precision.
:::

## Examples

```flr
// Use "libc.so.6" on Linux and "libSystem.B.dylib" on macOS.
const lib = ffi::open("msvcrt.dll", {
    "abs":    "int(int)",
    "strlen": "u64(cstring)",
    "strcmp": "int(cstring, cstring)"
});

io::print(lib::abs(-42));          // 42
io::print(lib::strlen("hello"));   // 5
io::print(lib::strcmp("a", "b"));  // -1

ffi::close(lib);
```

```flr
const lib = ffi::open("msvcrt.dll", {
    "getenv": "ptr(cstring)",
    "malloc": "ptr(u64)",
    "free":   "void(ptr)"
});

const path_ptr = lib::getenv("PATH");
io::print(ffi::read_string(path_ptr, 4));

const mem = lib::malloc(3);
ffi::write_bytes(mem, [72, 105, 0]); // "Hi\0"
io::print(ffi::read_string(mem));    // "Hi"
lib::free(mem);

ffi::close(lib);
```

### Callbacks

C function pointers, such as event handlers, can be passed with `ffi::callback`. The handler receives the C arguments as Fleur values and its return value is converted to the declared return type. Release callbacks with `ffi::close_callback` when they are no longer needed.

```flr
const libc = ffi::open("msvcrt.dll", {
    "qsort": "void(ptr, u64, u64, ptr)",
    "malloc": "ptr(u64)",
    "free":   "void(ptr)"
});

func read_i32(ptr) {
    const bytes = ffi::read_bytes(ptr, 4);
    return bytes[0] + bytes[1] * 256 + bytes[2] * 65536 + bytes[3] * 16777216;
}

const buffer = libc::malloc(12);
ffi::write_bytes(buffer, [3, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0]);

const compare = ffi::callback(func(a, b) {
    const x = read_i32(a);
    const y = read_i32(b);
    if x < y return -1;
    if x > y return 1;
    return 0;
}, "int(ptr, ptr)");

libc::qsort(buffer, 3, 4, compare);
libc::free(buffer);
ffi::close_callback(compare);
```

:::caution
Memory helpers accept raw addresses and cannot verify that a pointer is valid or that a buffer is large enough. Passing an invalid pointer or reading past allocated memory can crash the process. Always close libraries with `ffi::close`, and do not use them afterwards.
:::
