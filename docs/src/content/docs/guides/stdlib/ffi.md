---
title: FFI Module
description: Reference for the fleur ffi module.
---

Call functions from native C libraries. The module also provides built-in C runtime access, memory allocation, and typed memory helpers so simple bindings do not require a hand-written `libc` wrapper.

## Properties

| Member         | Description                                                                 |
|:---------------|:----------------------------------------------------------------------------|
| `suffix`       | Platform-specific dynamic library extension without the leading dot (`dll`, `so`, or `dylib`). |
| `pointer_size` | Pointer width in bytes for the current platform (`8` on 64-bit, `4` on 32-bit). |
| `libc`         | Path or name of the platform C runtime library, ready to pass to `ffi::open`. |

## Methods

| Member                            | Return Type | Description                                                                                                  |
|:----------------------------------|:------------|:-------------------------------------------------------------------------------------------------------------|
| `open(path, signatures)`          | `Struct`    | Loads the native library at `path` and binds `signatures`. Supports path aliases from `fleur.json`.          |
| `close(lib)`                      | `Null`      | Closes a library returned by `ffi::open`. Safe to call more than once.                                       |
| `alloc(size)`                     | `Number`    | Allocates `size` uninitialized bytes with C `malloc` and returns the pointer address.                        |
| `calloc(count, size)`             | `Number`    | Allocates zero-initialized memory with C `calloc` and returns the pointer address.                            |
| `realloc(ptr, size)`              | `Number`    | Resizes a C allocation and returns the new pointer address. `ptr` may be `null` to allocate fresh memory.    |
| `free(ptr)`                       | `Null`      | Frees memory with C `free`. Accepts `null` or `0` as a no-op.                                                 |
| `alloc_string(str)`               | `Number`    | Allocates a null-terminated UTF-8 copy of `str` and returns its pointer. Release it with `ffi::free`.         |
| `read_string(ptr, length?)`       | `String`    | Reads a UTF-8 C string from `ptr`. An optional byte length limits how much is read.                            |
| `write_string(ptr, str, offset?)` | `Null`      | Writes a null-terminated UTF-8 string to `ptr + offset`.                                                      |
| `read_bytes(ptr, length, offset?)`| `Array`     | Reads `length` bytes from `ptr + offset` and returns them as numbers.                                         |
| `write_bytes(ptr, bytes, offset?)`| `Null`      | Writes an array of byte values to `ptr + offset`.                                                             |
| `read_<type>(ptr, offset?)`       | `Number`    | Reads a little-endian value of `<type>` from `ptr + offset`.                                                  |
| `write_<type>(ptr, value, offset?)`| `Null`     | Writes a little-endian value of `<type>` to `ptr + offset`.                                                   |
| `callback(fn, signature)`         | `Number`    | Wraps a Fleur function or procedure as a C function pointer with the given signature.                         |
| `close_callback(ptr)`             | `Null`      | Releases a callback created by `ffi::callback`. Do not use the pointer afterwards.                             |

Typed memory helpers support the types `u8`, `i8`, `u16`, `i16`, `u32`, `i32`, `u64`, `i64`, `f32`, `f64`, and `ptr`. For example, `ffi::write_u64(memory, value, 8)` writes a 64-bit value at offset 8, and `ffi::read_u64(memory, 8)` reads it back. The `ptr` helpers accept `null` when writing and always return a `Number` address when reading.

### Opening Libraries

`ffi::open` accepts path aliases from `fleur.json` (such as `@libs/mylib.dll`), absolute paths, and relative paths resolved from the current working directory. Bare library names that do not exist locally are passed directly to the operating system's dynamic library loader.

Use `ffi.libc` to open the platform C runtime library:

```flr
const libc = ffi::open(ffi.libc, { ... });
```

It is `msvcrt.dll` on Windows, `/usr/lib/libSystem.B.dylib` on macOS, and `libc.so.6` on Linux. The allocation and string helpers use the same C runtime automatically.

### Signatures

Each entry in `signatures` is a string in the form `"return_type(arg1, arg2, ...)"`. C type names and qualifiers are supported. For example:

```flr
const libc = ffi::open(ffi.libc, {
    "abs":    "int(int)",
    "strlen": "size_t(cstring)",
    "strcmp": "int(const char*, const char*)",
    "malloc": "void*(size_t)",
    "free":   "void(void*)"
});
```

Bound functions are called directly on the returned library:

```flr
io::print(libc::abs(-42));        // 42
io::print(libc::strlen("hello")); // 5
ffi::close(libc);
```

### Supported Types

| Category | Type Names |
|:---------|:-----------|
| Integer  | `char`, `signed char`/`int8_t`/`i8`, `unsigned char`/`uint8_t`/`u8`, `short`/`int16_t`/`i16`, `unsigned short`/`ushort`/`uint16_t`/`u16`, `int`/`signed`/`signed int`, `int32_t`/`i32`, `uint`/`unsigned`/`unsigned int`/`uint32_t`/`u32`, `long`/`long int`, `unsigned long`/`unsigned long int`, `long long`/`int64_t`/`i64`, `unsigned long long`/`uint64_t`/`u64`, `size_t`/`usize`/`uintptr_t`, `intptr_t`/`ssize_t`/`ptrdiff_t`, `i64_fast`, `u64_fast` |
| Float    | `float`/`f32`, `double`/`f64` |
| Boolean  | `bool`, `_bool` |
| Pointer  | `ptr`, `pointer`, `void*`, and any other C pointer type such as `int*` |
| String   | `cstring`, `char*`, `char *`, `string` |
| Void     | `void` (return type only) |

The qualifiers `const`, `volatile`, `restrict`, `register`, `static`, and `extern` are ignored. `long` is 32-bit on Windows and 64-bit on other platforms; pointer-sized integer types follow `ffi.pointer_size`. `char*` is treated as `cstring`, while other pointer types are treated as `ptr`. Use `void*` or `ptr` for a `char*` value that should remain a raw pointer address.

Integer and float arguments take a `Number`, and boolean arguments take a `Boolean`. Pointer and `cstring` arguments accept a `Number` address, a `String` (encoded as UTF-8 and null-terminated), an `Array` of bytes, or `null`. Pointer results are returned as `Number` values, while `cstring` results are returned as `String` values.

:::note
Fleur has no separate pointer or 64-bit integer type, so both are represented as `Number`. Integer values beyond the safe range (`2^53 - 1`) may lose precision.
:::

## Examples

### Using the C Runtime

```flr
const libc = ffi::open(ffi.libc, {
    "abs":    "int(int)",
    "strlen": "size_t(cstring)",
    "strcmp": "int(const char*, const char*)",
    "getenv": "void*(cstring)"
});

io::print("Library: ", libc.path);       // msvcrt.dll, libSystem.B.dylib, or libc.so.6
io::print(libc::abs(-42));               // 42
io::print(libc::strlen("hello"));        // 5
io::print(libc::strcmp("a", "b"));       // -1

const path_ptr = libc::getenv("PATH");
io::print(ffi::read_string(path_ptr, 8));

ffi::close(libc);
```

### Strings and Allocation

```flr
const message = ffi::alloc_string("Hello from Fleur");
io::print(ffi::read_string(message)); // Hello from Fleur

ffi::write_string(message, "Updated");
io::print(ffi::read_string(message)); // Updated
ffi::free(message);

// Allocate an array of three zero-initialized 32-bit integers.
const values = ffi::calloc(3, 4);
ffi::write_u32(values, 42, 0);
ffi::write_u32(values, 7, 4);
io::print(ffi::read_u32(values, 0)); // 42
io::print(ffi::read_u32(values, 4)); // 7
ffi::free(values);
```

### Callbacks

C function pointers, such as event handlers, can be passed with `ffi::callback`. The handler receives the C arguments as Fleur values and its return value is converted to the declared return type. Release callbacks with `ffi::close_callback` when they are no longer needed.

```flr
const libc = ffi::open(ffi.libc, {
    "qsort": "void(void*, size_t, size_t, ptr)"
});

const numbers = ffi::calloc(3, 4);
ffi::write_u32(numbers, 3, 0);
ffi::write_u32(numbers, 1, 4);
ffi::write_u32(numbers, 2, 8);

const compare = ffi::callback(func(a, b) {
    const x = ffi::read_u32(a);
    const y = ffi::read_u32(b);
    if x < y return -1;
    if x > y return 1;
    return 0;
}, "int(void*, void*)");

libc::qsort(numbers, 3, 4, compare);
io::print(ffi::read_u32(numbers, 0), ffi::read_u32(numbers, 4), ffi::read_u32(numbers, 8)); // 1 2 3

ffi::free(numbers);
ffi::close_callback(compare);
ffi::close(libc);
```

:::caution
Memory helpers accept raw addresses and cannot verify that a pointer is valid or that a buffer is large enough. Passing an invalid pointer or reading past allocated memory can crash the process. Always free C allocations, release callbacks, and close libraries when done, and do not use them afterwards.
:::
