---
title: Structs
description: Custom data structures in fleur.
---

Structs allow you to define custom data types with named properties and methods.

## Definition

```flr
struct Point {
    x,
    y
}
```

## Constructor

:::note
Using `const` to declare an instance of struct makes it **immutable**. You will not be able to modify its properties or call methods that attempt to modify `this`.
:::

Structs can be instantiated using literal syntax. All defined properties must be provided:

```flr
const p = Point { x: 10, y: 20 };
io::print(p.x); // 10
```

To customize construction or hide properties you don't want the user to define themselves, define a `::new` method on the struct. Only `::new` can be called directly on a struct definition; other static methods are not supported.

```flr
struct User {
    name,
    age
}

User::new(name, age) {
    return User { name: name, age: age };
}

const u = User::new("Alex", 25);
```

## Accessing Members: `.` vs `::`

Struct instances use two different operators to access their members:

- **Properties** (Values) are accessed using the dot `.` operator.
- **Methods** (Functions) are accessed using the double-colon `::` operator.

```flr
struct Point { x, y }
Point::move(dx, dy) {
    this.x += dx;
    this.y += dy;
}

var p = Point { x: 10, y: 20 };
io::print(p.x);    // Access property with .
p::move(5, 5);     // Call method with ::
```

## Instance Methods

Instance methods use `this` to refer to the current struct instance.

```flr
User::is_adult() {
    return this.age >= 18;
}

if u::is_adult() {
    io::print("Welcome");
}
```

## Custom String Representation

Define a `string` method to control how a struct instance is rendered by `io::print`, string
concatenation and other stdlib helpers that convert values to strings.

```flr
struct Point {
    x,
    y
}

const p = Point { x: 10, y: 20 };
io::print(p);              // Point { x: 10, y: 20 }

Point::string() {
    return "Point(" + this.x + ", " + this.y + ")";
}

io::print(p);              // Point(10, 20)
```

If no `string` method is defined, the struct falls back to its default `Name { field: value, ... }` representation.
