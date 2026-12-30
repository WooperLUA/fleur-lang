---
title: Errors
description: Working with the Error struct in fleur.
---

Errors are represented by the built-in `Error` struct. Errors are created manually or thrown automatically by fleur, and can be caught with `try`/`catch` (see [Error Handling](../error-handling/)).

## Creating Errors

Custom errors can be created using the built-in `Error` type.

```flr
const my_error = Error::new("Something went wrong"); // Runtime
const my_precise_error = Error::new("Something went wrong again", "PreciseError"); // PreciseError
```

### Constructor

| Member                   | Returns | Description                                                                              |
|:-------------------------|:--------|:-----------------------------------------------------------------------------------------|
| `Error::new(msg, type?)` | `Error` | Creates a new Error with a message `msg` and an optional `type` *(defaults to Runtime)*. |

### Properties

| Property   | Type     | Description                                                      |
|:-----------|:---------|:-----------------------------------------------------------------|
| `message`  | `String` | The error message.                                               |
| `type`     | `String` | The error type *(defaults to `Runtime`)*.                        |

```flr
const err = Error::new("Something went wrong", "PreciseError");
io::print(err.message); // Something went wrong
io::print(err.type);    // PreciseError
```

### Methods

| Method    | Returns | Description                                             |
|:----------|:--------|:--------------------------------------------------------|
| `throw()` | `Never` | Halts execution and triggers the nearest `catch` block. |

```flr
func validate_age(age) {
    if age < 0 {
        Error::new("Age cannot be negative", "InvalidArgument")::throw();
    }
}
```
