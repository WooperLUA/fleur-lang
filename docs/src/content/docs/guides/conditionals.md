---
title: Conditionals
description: Branching with if in fleur.
---

## If Statement

The `if` statement executes code based on a boolean condition.

```flr
const age = 20;

if age >= 18 {
    io::print("Adult");
} else {
    io::print("Minor");
}
```

### One-Line If

One-line `if` statements can be written in a shorter syntax without `{}`.

```flr
const age = 20;

if age >= 18
    io::print("Adult");
else
    io::print("Minor");
```

### Conditional Expressions

An `if`/`else` can also be used as an expression, which makes it behave like a ternary. The `else` branch is required, and both branches are expressions.

```flr
const age = 20;
const label = if age >= 18 "Adult" else "Minor";
io::print(label);
```

This is especially useful in assignments and return statements.

```flr
func sign(value) {
    return if value < 0 "negative" else "positive";
}
```

While conditional expressions can be nested, avoid nesting when it makes the code hard to read, understand, or refactor.

```flr
// That's a bad practice, use when expressions or a Map.
func grade_from_score(score) {
    return if score > 18 "A"
           else if score > 14 "B"
           else if score > 10 "C"
           else if score > 6 "D"
           else "E";
}
```
