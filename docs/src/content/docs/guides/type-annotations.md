---
title: Type Annotations
description: Optional runtime type annotations in fleur.
---

fleur supports optional type annotations for variables, struct fields, and functions. These annotations help catch type mismatches at runtime.

## Variable Annotations

You can annotate variables during declaration using the `: Type` syntax.

```flr
const count: Number = 42;
const name: String = "fleur";
const isActive: Boolean = true;
const values: Array = [1, 2, 3];
const instance: Struct = A {};
```

If a value of a different type is assigned, fleur will throw a runtime error.

## Struct Field Annotations

Struct fields can be annotated to ensure that instances are created with the correct data types.

```flr
struct User {
    name: String,
    age: Number
}

const alice = User { name: "Alice", age: 30 };
// const bob = User { name: "Bob", age: "thirty" }; // Error: age must be a Number
```

## Function and Procedure Annotations

Functions can have annotations for both parameters and return values.

```flr
func add(a: Number, b: Number): Number {
    return a + b;
}

proc greet(name: String) {
    io::print("Hello, " + name);
}
```

If a parameter type or the return type does not match the annotation, an error is thrown.

## The `Any` Type

The special `Any` type accepts any value, effectively disabling type checking for that variable or parameter. This is useful when you need maximum flexibility.

:::note
Use `Any` sparingly. It defeats the purpose of type annotations and can hide bugs.
:::

```flr
const data: Any = 42;
data = "now a string";  // OK
data = [1, 2, 3];       // OK

func log(value: Any) {
    io::print(value);
}
```

## Custom Types

You can use your own structs as type annotations.

```flr
struct Point { x: Number, y: Number }

func distance(p: Point): Number {
    // ...
}
```

## Union Types

By using the `or` operator, you can specify that a value is either a type or another type.

```flr
const numb_or_str: Number or String = 6; // or "6"
```

## Type Aliases

Use `type` to give a name to an existing type or union. Aliases are expanded by the parser wherever they are used, so they cost nothing at runtime.

```flr
type Callable = Function or Procedure or NativeFunction;
type Identifier = Number or String;

const callback: Callable = func() => io::print("called");
const id: Identifier = "user-42";
```

An alias can reference aliases declared later in the same file. Circular aliases are reported as parser errors.

```flr
type Response = Success or Failure;
type Success = Number;
type Failure = String;
```

Add `pub` to make an alias available to other files. Import it like any other public declaration.

```flr
// types.flr
pub type Callable = Function or Procedure or NativeFunction;
```

```flr
// main.flr
import [Callable] in "./types.flr";

const callback: Callable = func() => io::print("called");
```
