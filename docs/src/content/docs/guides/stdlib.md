---
title: Standard Library Reference
description: Overview of fleur built-in modules.
---

fleur comes with several built-in modules to handle I/O, math, strings, and more.

## Modules as Struct Instances

In fleur, standard library modules are actually **instances of structs**. This is why you use the dot `.` operator for properties and the double-colon `::` syntax for methods, as explained in the [Structs Guide](../structs/#accessing-members--vs-).

For example, in the `math` module:
```flr
const p = math.PI;      // PI is a property (a value)
const s = math::sqrt(9); // sqrt is a method (a function)
```

## Available Modules

- [**`crypto`**](./crypto/): Hashing and random identifier generation.
- [**`dir`**](./dir/): Directory system operations.
- [**`encoding`**](./encoding/): Encoding and decoding utilities.
- [**`ffi`**](./ffi/): Calling functions from native C libraries.
- [**`file`**](./file/): File system operations.
- [**`http`**](./http/): Synchronous HTTP requests.
- [**`io`**](./io/): Basic input and output functionality.
- [**`json`**](./json/): JSON parser and stringifier.
- [**`math`**](./math/): Mathematical constants and functions.
- [**`os`**](./os/): Operating system and process information.
- [**`reflect`**](./reflect/): Metaprogramming and introspection for Structs.
- [**`regex`**](./regex/): Regular expression utilities.
- [**`str`**](./str/): String manipulation utilities.
- [**`test`**](./test/): Test-related utilities.
- [**`time`**](./time/): Time-related utilities.
- [**`tui`**](./tui/): Double-buffered Terminal User Interface engine.
- [**`types`**](./types/): Type checking and explicit conversion.
- [**`yaml`**](./yaml/): YAML parser and stringifier.

