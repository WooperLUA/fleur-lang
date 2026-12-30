---
title: Null Coalescing
description: Handling null values with the ?? and ??= operators in fleur.
---

The `??` (null coalescing) operator provides a concise way to handle `null` values. It returns the left operand if it is not `null`; otherwise, it evaluates and returns the right operand.

This operator short-circuits, meaning the right side is only evaluated if the left side is actually `null`.

```flr
const name = user_name ?? "Anonymous";
const port = os.env::get("PORT") ?? 8080;

// expensive_function() is only called if config is null
const my_config = config ?? expensive_function();
```

Use the `??=` assignment operator to assign to a variable only when its current value is `null`:

```flr
var name = null;
name ??= "Anonymous"; // "Anonymous"
name ??= "Other";     // still "Anonymous"
```
