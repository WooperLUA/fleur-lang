---
title: Operators
description: Arithmetic, assignment, comparison, logical, and bitwise operators in fleur.
---

## Arithmetic Operators

| Operator    | Description                                         |
|:------------|:-----------------------------------------------------|
| `+`         | Addition (also String, Array, and Set concatenation) |
| `-`         | Subtraction                                         |
| `*`         | Multiplication                                      |
| `/`         | Division *(throws an `Error` when dividing by `0`)* |
| `%`         | Modulo *(throws an `Error` when mod by `0`)*        |
| `^`         | Exponentiation                                      |
| `-` (unary) | Negation                                            |

```flr
const sum = 10 + 5;
const negative_ten = -10;
const greeting = "Hello " + "World";
const combined = [1, 2] + [3, 4]; // [1, 2, 3, 4]
const union = Set::new(1, 2) + Set::new(2, 3); // Set(1, 2, 3)
```

## Assignment Operators

| Operator | Description             |
|:---------|:------------------------|
| `=`      | Assignment              |
| `+=`     | Add and assign          |
| `-=`     | Subtract and assign     |
| `*=`     | Multiply and assign     |
| `/=`     | Divide and assign       |
| `%=`     | Modulo and assign       |
| `^=`     | Exponentiate and assign |
| `??=`    | Assign if null          |

See [Null Coalescing](../null-coalescing/) for `??`.

## Comparison Operators

| Operator | Description              |
|:---------|:-------------------------|
| `==`     | Equal to                 |
| `!=`     | Not equal to             |
| `is`     | Same reference           |
| `<`      | Less than                |
| `>`      | Greater than             |
| `<=`     | Less than or equal to    |
| `>=`     | Greater than or equal to |

`==` and `!=` compare by value, including deep equality for complex types. See [Deep Equality](../deep-equality/) for details.

The `is` operator compares references, not values: `a is b` is `true` only when both operands are the exact same value in memory. This applies to primitives too, so two separately created values such as `1` and `1` are not identical. There is no `is not`; use `not (a is b)` instead.

```flr
struct Point { x, y }
const p = Point { x: 1, y: 2 };
const same = p;
const copy = @p;

io::print(p == copy); // true
io::print(p is same); // true
io::print(p is copy); // false
```

Comparisons can be chained, like in math. `1 < x < 5` is equivalent to `1 < x and x < 5`, but `x` is evaluated only once:

```flr
if 1 < x < 5 {
    // x is greater than 1 and less than 5
}

if 0 <= index < items::length() {
    // index is in bounds
}
```

## Logical Operators

| Operator | Description                |
|:---------|:---------------------------|
| `and`    | Logical AND                |
| `or`     | Logical OR                 |
| `xor`    | Logical XOR (Exclusive OR) |
| `not`    | Logical NOT                |

```flr
if x > 0 and not is_finished {
    // ...
}
```

## Bitwise Operators

| Operator | Description         |
|:---------|:--------------------|
| `band`   | Bitwise AND         |
| `bor`    | Bitwise OR          |
| `bxor`   | Bitwise XOR         |
| `bshl`   | Bitwise shift left  |
| `bshr`   | Bitwise shift right |

```flr
const a = 5;  // Binary: 101
const b = 3;  // Binary: 011

const and_result = a band b;  // 1   (Binary: 001)
const or_result  = a bor b;   // 7   (Binary: 111)
const xor_result = a bxor b;  // 6   (Binary: 110)

const shift_left  = a bshl 1; // 10  (Binary: 1010)
const shift_right = a bshr 1; // 2   (Binary: 010)
```
