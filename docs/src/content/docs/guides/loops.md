---
title: Loops
description: Iteration with for and while loops in fleur.
---

## For Loops

### Ranges

`for` loops in fleur primarily operate over **Ranges**. See the [Ranges Guide](../ranges/) for more details.

### Arrays, Sets, and Strings

`for` loops can also operate over **Arrays**, **Sets**, and **Strings**.

```flr
for elt in [1, 2, 3, 4, 5] {
    io::print(elt);
}

for elt in Set::new(1, 2, 3, 4, 5) {
    io::print(elt);
}

for char in "fleur" {
    io::print(char); // f, l, e, u, r
}
```

### Indexes

When iterating an **Array**, **Set**, or **String**, you can bind a second identifier to the zero-based index of each element:

```flr
for elt, idx in ["a", "b", "c"] {
    io::print(idx, elt);
}

for char, idx in "abc" {
    io::print(idx, char);
}
```

Index bindings are only supported for Arrays, Sets, and Strings. Using one while iterating a **Range**, **Map literal**, or **Struct literal** is a syntax error.

### One-Line For Loops

One-line `for` loops can be written in a shorter syntax without `{}`.

```flr
for elt in [1, 2, 3, 4, 5]
    io::print(elt);

for elt in Set::new(1, 2, 3, 4, 5)
    io::print(elt);
```

## While Loops

The `while` loop continues to execute as long as its condition remains true. The condition is evaluated *before* each iteration.

```flr
var count = 0;
while count < 3 {
    io::print("Count is: ", count);
    count += 1;
}
```

One-line `while` loops can be written in a shorter syntax without `{}`.

```flr
var arr = [1, 2, 3];
while not arr::empty()
    arr::shift();
```

## Break and Continue

Use the `break` or `continue` keyword to exit or continue iteration.

```flr
for i in 1..10 {
    continue;
    break; // unreachable
}
```
