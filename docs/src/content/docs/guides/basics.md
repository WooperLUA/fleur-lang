---
title: Language Basics
description: Variables, Types, and Operators in fleur.
---

fleur is a dynamically typed language with a clean and modern syntax.

## Variables

fleur supports two types of variable declarations: `const` and `var`.

- `const`: Declares a constant variable that cannot be reassigned.
- `var`: Declares a mutable variable that can be reassigned.

### Immutability of Complex Types

When you use `const` with complex types like **Arrays, Sets, Maps, and Structs**, the value itself becomes immutable.
You cannot modify the contents of the collection or the properties of the struct.
Immutability is `deep`, meaning you cannot mutate complex types inside a complex type.

```flr
const arr = [1, 2, 3];
// arr::add(4); // Error: Cannot modify a constant array

const user = User { name: "Alice" };
// user.name = "Bob"; // Error: Cannot modify a constant struct
```

```flr
const a = 10;
var b = 20;
b = 30; // OK
// a = 15; // Error
```

## Data Types

### Primitive Types

- **Number**: 64-bit floating point numbers. Supports underscores for readability and leading decimal points.
  ```flr
  const x = 42;
  const y = 3.14;
  const z = .5;
  const large = 1_000_000;
  ```
- **String**: Sequences of characters, enclosed in double quotes. Supports escape characters:
    - `\n` Newline
    - `\t` Tab
    - `\r` Carriage return
    - `\"` Double quote
    - `\\` Backslash
  ```flr
  const name = "fleur Lang";
  const message = "Hello\nWorld";
  ```
- **Boolean**: Logical values `true` or `false`.
  ```flr
  const is_active = true;
  ```
- **Null**: Represents the absence of a value.
  ```flr
  const data = null;
  ```

### Complex Types

- **Arrays**: Ordered collections of values. See the [Arrays Guide](../arrays).
- **Sets**: Ordered collections of unique values. See the [Sets Guide](../sets).
- **Maps**: Collections of key-value pairs. See the [Maps Guide](../maps).
- **Structs**: Custom data structures with named properties. See the [Structs Guide](../structs).
- **Ranges**: Represent a sequence of numbers (e.g., `1..10`). See the [Ranges Guide](../ranges).
- **Errors**: Represent an error that exits the program unless caught. See the [Errors Guide](../errors).

## Operators

### Arithmetic Operators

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

### Assignment Operators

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

### Comparison Operators

| Operator | Description              |
|:---------|:-------------------------|
| `==`     | Equal to                 |
| `!=`     | Not equal to             |
| `is`     | Same reference           |
| `<`      | Less than                |
| `>`      | Greater than             |
| `<=`     | Less than or equal to    |
| `>=`     | Greater than or equal to |

The `is` operator compares references, not values: `a is b` is `true` only when both operands are the exact same value in memory. This applies to primitives too, so two separately created values such as `1` and `1` are not identical. There is no `is not`; use `not (a is b)` instead.

Comparisons can be chained, like in math. `1 < x < 5` is equivalent to `1 < x and x < 5`, but `x` is evaluated only
once:

```flr
if 1 < x < 5 {
    // x is greater than 1 and less than 5
}

if 0 <= index < list::length() {
    // index is in bounds
}
```

### Logical Operators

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

### Clone Operator

`@x` is shorthand for `reflect::clone(x)` and creates a deep copy of a value.

The `@` operator applies to the entire expression that follows it, so `@matrix[0]` clones the element at index `0`,
while `@p.x` clones the value of property `x`.

To clone a value first and then operate on the copy, wrap the value in parentheses:

```flr
var matrix = [[1, 2], [3, 4]];

var row = @matrix[0];  // clones matrix[0]
var copy = @matrix;    // clones matrix

// Parentheses make @ apply only to matrix, then ::add runs on the clone
var extended = (@matrix)::add([5, 6]);
```

### Pipe Operator

The `|>` operator is shorthand syntax for passing the value on its left as the first argument of the call on its right. It makes nested calls easier to read and can be chained:

```flr
const piped = [1, 2, 3]
    |> math::sum()
    |> math::sqrt();

const nested = math::sqrt(math::sum([1, 2, 3])); // same as piped
```

When the right side is a call, the piped value is inserted before its existing arguments, so `5 |> add(3)` is shorthand for `add(5, 3)`:

```flr
func add(a, b) {
    return a + b;
}

io::print(5 |> add(3)); // 8
```

:::note
Pipes are best used for chains or for untangling nested calls. For a single call, prefer writing it directly: use `add(5, 3)` instead of `5 |> add(3)`.
:::

A callable name can also be used without parentheses: `5 |> math::sqrt` is shorthand for `math::sqrt(5)`. The pipe has low precedence, so arithmetic and comparisons are evaluated before being piped. Wrap a pipeline in parentheses to use its result in a larger expression:

```flr
const average = (items |> math::sum()) / items::length();
```

### Null Coalescing Operator

The `??` (null coalescing) operator provides a concise way to handle `null` values. It returns the left operand if it is
not `null` otherwise, it evaluates and returns the right operand.
This operator short-circuits, meaning the right side is only evaluated if the left side is actually `null`.

```flr
const name = user_name ?? "Anonymous";
const port = os.env::get("PORT") ?? 8080;

// expensive_function() is only called if config is null
const my_config = config ?? expensive_function();
```

### Bitwise Operators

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