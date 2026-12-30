---
title: Variables
description: Declaring variables and constants in fleur.
---

fleur supports two types of variable declarations: `const` and `var`.

- `const` declares a constant variable that cannot be reassigned.
- `var` declares a mutable variable that can be reassigned.

```flr
const a = 10;
var b = 20;
b = 30; // OK
// a = 15; // Error
```

## Deep Immutability

When you use `const` with complex types such as **Arrays, Sets, Maps, and Structs**, the value itself becomes immutable. You cannot modify the contents of the collection or the properties of the struct.

Immutability is **deep**, meaning nested complex values inside a complex value are also immutable.

```flr
const arr = [1, 2, 3];
// arr::add(4); // Error: Cannot modify a constant array

struct User { name }
const user = User { name: "Alice" };
// user.name = "Bob"; // Error: Cannot modify a constant struct
```

```flr
const matrix = [[1, 2], [3, 4]];
// matrix[0][0] = 99; // Error: Cannot modify a constant array
```
