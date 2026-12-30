---
title: Data Types
description: Primitive and complex data types in fleur.
---

fleur is a dynamically typed language with a clean and modern syntax.

## Primitive Types

### Number

64-bit floating point numbers. Supports underscores for readability and leading decimal points.

```flr
const x = 42;
const y = 3.14;
const z = .5;
const large = 1_000_000;
```

### String

Sequences of characters, enclosed in double quotes. Supports the following escape characters:

- `\n` Newline
- `\t` Tab
- `\r` Carriage return
- `\"` Double quote
- `\\` Backslash

```flr
const name = "fleur Lang";
const message = "Hello\nWorld";
```

### Boolean

Logical values `true` or `false`.

```flr
const is_active = true;
```

### Null

Represents the absence of a value.

```flr
const data = null;
```

## Complex Types

- **Arrays**: Ordered collections of values. See the [Arrays Guide](../arrays/).
- **Sets**: Ordered collections of unique values. See the [Sets Guide](../sets/).
- **Maps**: Collections of key-value pairs. See the [Maps Guide](../maps/).
- **Structs**: Custom data structures with named properties. See the [Structs Guide](../structs/).
- **Ranges**: Represent a sequence of numbers (e.g., `1..10`). See the [Ranges Guide](../ranges/).
- **Errors**: Represent an error that exits the program unless caught. See the [Errors Guide](../errors/) and [Error Handling Guide](../error-handling/).

Functions and procedures are callable values; see the [Functions & Procedures Guide](../functions/).

Use [`types::of` and `types::check`](../stdlib/types/) to inspect or check a value's type at runtime.
