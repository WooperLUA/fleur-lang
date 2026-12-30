---
title: When
description: Pattern matching with when in fleur.
---

The `when` statement is an alternative to `switch` or multiple `if-else` blocks. It evaluates an expression and matches it against several cases.

## When Statement

- **Cases**: Each case is defined by a value followed by `=>` and a block of code `{}`. One-line statements don't require `{}`.
- **Multiple alternatives**: Separate several values with commas to run the same body for any of them.
- **Guard clauses**: A case expression that produces a Boolean is treated as a condition. Guards are evaluated in order and match when the condition is truthy.
- **Else**: An optional `else` case can be provided to handle any values not covered by other cases.
- **Deep Equality**: Matching uses deep equality for complex types (Arrays, Structs, etc.).

```flr
var status = 1;

when status {
    0 => io::print("Idle");
    1, 2, 3 => io::print("Running");
    status > 10 => io::print("Out of range");
    else => {
        io::print("Unknown");
        status = 0;
    }
}
```

## When Expression

`when` can also be used as an expression, so each case produces a value. This is useful in assignments and return statements.

```flr
func describe(status) {
    return when status {
        0 => "Idle";
        1, 2, 3 => "Running";
        status > 10 => "Out of range";
        else => "Unknown";
    };
}

const label = when status {
    0 => "Idle";
    1 => "Running";
    else => "Unknown";
};
```

If no case matches and there is no `else` case, the expression evaluates to `null`.

Boolean values are still matched as literals when the value being matched is a Boolean. Otherwise, a Boolean case expression is treated as a guard.

## Declarations Before Cases

`var` and `const` declarations can be placed after the `when` subject and before the first case. They are scoped to the entire `when`, so case values, guards, and bodies can reuse them without leaking into the surrounding scope:

```flr
func classify(score) {
    return when score {
        const doubled = score * 2;
        var threshold = 10;

        doubled > threshold => "high";
        doubled == 4 => "two";
        else => "low";
    };
}
```

Declarations must come before the first case; a declaration after a case is a syntax error.
