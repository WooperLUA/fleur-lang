---
title: Regex Module
description: Reference for the fleur regex module.
---

Regular expression utilities.

## Methods

| Member                      | Return Type    | Description                                                                                                                                           |
|:----------------------------|:---------------|:------------------------------------------------------------------------------------------------------------------------------------------------------|
| `test(pattern, s, flags?)`  | `Boolean`      | Returns `true` if the `pattern` matches anywhere in string `s`.<br/> Throws an `Error` when passing an invalid `pattern`.                             |
| `replace(pattern, s, replacement, flags?)` | `String` | Returns a new string where every match of `pattern` in `s` is replaced with `replacement`. Throws an `Error` when passing an invalid `pattern`. |
| `match(pattern, s, flags?)` | `Array`,`Null` | Returns an Array of matches found in string `s` using the `pattern` *or `null` if no match.* Throws an `Error` when passing an invalid `pattern`.     |

### Examples

```flr
const is_valid = regex::test("^[a-z]+$", "hello"); // true
const matches = regex::match("\\d+", "abc 123 def 456"); // ["123", "456"]
const replaced = regex::replace("\\d+", "abc 123 def 456", "#"); // "abc # def #"
```

