---
title: Clone Operator
description: Deep copying values with the @ operator in fleur.
---

`@x` is shorthand for [`reflect::clone(x)`](../stdlib/reflect/) and creates a deep copy of a value.

The `@` operator applies to the entire expression that follows it, so `@matrix[0]` clones the element at index `0`, while `@p.x` clones the value of property `x`.

To clone a value first and then operate on the copy, wrap the value in parentheses:

```flr
var matrix = [[1, 2], [3, 4]];

var row = @matrix[0];  // clones matrix[0]
var copy = @matrix;    // clones matrix

// Parentheses make @ apply only to matrix, then ::add runs on the clone
var extended = (@matrix)::add([5, 6]);
```
