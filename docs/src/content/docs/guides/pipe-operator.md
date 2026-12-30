---
title: Pipe Operator
description: Chaining calls with the |> operator in fleur.
---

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
