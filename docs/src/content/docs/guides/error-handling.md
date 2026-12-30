---
title: Error Handling
description: Handling runtime and custom errors with try-catch in fleur.
---

fleur uses a `try-catch` mechanism for handling both runtime and custom errors.

For the `Error` struct itself, including its properties and methods, see the [Errors Guide](../errors/).

## Try-Catch

The `try` block allows you to execute code that might fail, while the `catch` block handles any resulting errors.

```flr
try {
    const arr = [1, 2];
    io::print(arr[99]); // Triggers OutOfBounds error
} catch err {
    // err is an Error object
    io::print("Caught error: ", err);
}
```

## One-Line Try-Catch

One-line `try | catch` statements can be written in a shorter syntax without `{}`.

```flr
const arr = [1, 2];

try
    io::print(arr[99]);
catch err
    io::print("Caught error: ", err);
```

## Throwing Errors

Use `Error::new` to create a custom error and call its `throw` method to trigger the nearest `catch` block.

```flr
func validate_age(age) {
    if age < 0 {
        Error::new("Age cannot be negative", "InvalidArgument")::throw();
    }
}
```

See the [Errors Guide](../errors/) for the `Error` struct's properties and methods.

## Standard Errors

When fleur encounters an issue during execution, it automatically throws an error *(usually a `Runtime` error)*.

These errors are wrapped in an `Error` object, so you can catch them just like custom errors.

```flr
try {
    const x = undefined_var;
} catch e {
    io::print(e); // Prints: "Runtime: Variable 'undefined_var' is not defined."
}
```
