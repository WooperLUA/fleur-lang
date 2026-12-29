---
title: Test Module
description: Reference for the fleur test module.
---

The `test` module provides basic assertions.

## Methods

| Member                             | Return Type | Description                                                                                                                                          |
|:-----------------------------------|:------------|:-----------------------------------------------------------------------------------------------------------------------------------------------------|
| `assert(assertion, name?)`         | `Boolean`   | Returns `true` if `assertion` is `true` or throws an `Error` *(with the optional `name` parameter)*.                                                 |
| `assert_eq(actual, expected, name?)` | `Boolean` | Returns `true` if `actual` deeply equals `expected` or throws an `Error`. Supports deep equality for Arrays, Sets, Maps, Structs, and Ranges.         |
| `assert_ne(actual, expected, name?)` | `Boolean` | Returns `true` if `actual` does not deeply equal `expected` or throws an `Error`.                                                                    |
| `assert_contains(container, value, name?)` | `Boolean` | Returns `true` if `container` contains `value` or throws an `Error`. Supports String substrings, Array/Set elements, and Map keys.              |
| `assert_throws(func, name?)`       | `Boolean`   | Invokes `func` with no arguments and returns `true` if it throws an `Error`, otherwise throws an assertion `Error`.                                  |

### Examples

```flr
test::assert(true); // true
test::assert(1 > 2, "1 > 2") // Runtime : Assertion failed => "1 > 2"

test::assert_eq([1, 2, 3], [1, 2, 3], "arrays are equal"); // true
test::assert_ne("hello", "world", "strings differ"); // true

test::assert_contains("hello world", "world"); // true
test::assert_contains([1, 2, 3], 2);           // true
test::assert_contains({"name": "fleur"}, "name"); // true

test::assert_throws(func() {
    Error::new("boom", "Test")::throw();
}, "throws an error"); // true
```
