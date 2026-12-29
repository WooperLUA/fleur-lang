---
title: Math Module
description: Reference for the fleur math module.
---

Provides mathematical constants and functions.

## Properties

| Member | Description                                                       |
|:-------|:------------------------------------------------------------------|
| `PI`     | The ratio of a circle's circumference to its diameter (~3.14159). |
| `E`      | Euler's number, the base of natural logarithms `e` (~2.718).      |
| `TAU`    | The ratio of the circumference to the radius of a circle  (~2π).  |
| `INF`    | The numeric value representing infinity.                          |
| `EPSILON`| The difference between `1` and the smallest number greater than `1`. |
| `SQRT2`  | The square root of `2` (~1.414).                                  |
| `LN2`    | The natural logarithm of `2` (~0.693).                            |
| `LN10`   | The natural logarithm of `10` (~2.303).                           |

## Methods

| Member            | Return Type | Description                                                                                                                          |
|:------------------|:------------|:-------------------------------------------------------------------------------------------------------------------------------------|
| `abs(x)`          | `Number`    | Returns the absolute value of `x`.                                                                                                   |
| `sign(x)`         | `Number`    | Returns `-1`, `0`, or `1` depending on whether `x` is negative, zero, or positive.                                                   |
| `cbrt(x)`         | `Number`    | Returns the cube root of `x`.                                                                                                        |
| `hypot(a, b, ...)`| `Number`    | Returns the Euclidean norm (square root of the sum of squares) of its arguments.                                                     |
| `sqrt(x)`         | `Number`    | Returns the square root of `x`.                                                                                                      |
| `pow(base, exp)`  | `Number`    | Returns the `base` raised to a power (`exp`) *(you can use the `^` operator)*.                                                       |
| `log(x, base)`    | `Number`    | Returns the natural logarithm of `x`with an optional `base` (10, 2 or 1 (for 1p)).                                                   |
| `min(a, b)`       | `Number`    | Returns the smaller of two numbers `a` and `b`.                                                                                      |
| `max(a, b)`       | `Number`    | Returns the larger of two numbers `a` and `b`.                                                                                       |
| `round(x)`        | `Number`    | Returns the value of `x rounded to the nearest integer.                                                                              |
| `floor(x)`        | `Number`    | Returns the largest integer less than or equal to `x`.                                                                               |
| `ceil(x)`         | `Number`    | Returns the smallest integer greater than or equal to `x`.                                                                           |
| `sin(x)`          | `Number`    | Returns the sine of `x` (in radians).                                                                                                |
| `cos(x)`          | `Number`    | Returns the cosine of `x` (in radians).                                                                                              |
| `tan(x)`          | `Number`    | Returns the tangent of `x` (in radians).                                                                                             |
| `asin(x)`         | `Number`    | Returns the inverse sine of `x` (in radians).                                                                                        |
| `acos(x)`         | `Number`    | Returns the inverse cosine of `x` (in radians).                                                                                      |
| `atan(x)`         | `Number`    | Returns the inverse tangent of `x` (in radians).                                                                                     |
| `atan2(y, x)`     | `Number`    | Returns the angle in the plane (in radians) between the positive x-axis and the ray from `(0, 0)` to `(x, y)`.                        |
| `random(range)`   | `Number`    | Returns a random number within the given `range`, will return integers or floats depending on the extremities of the range.          |
| `float(x)`        | `Number`    | Formats a number `x` to a single decimal place.                                                                                      |
| `int(x)`          | `Number`    | Parses a number `x` into an integer (truncating decimals).                                                                           |
| `clamp(x, range)` | `Number`    | Clamps the value `x` to be within the `range` (e.g., `math::clamp(15, 0..10)` returns `10`).                                         |
| `sum(ds)`         | `Number`    | Reduces an `array`, `set` or `range` to a sum *or throws an `error` if the `array` or `set` contains anything other than `numbers`*. |
| `exp(x)`          | `Number`    | Returns `e` raised to the power of `x`.                                                                                              |

### Examples

```flr
const radius = 5;
const area = math.PI * radius * radius;
const dice_roll = math::random(1..7); // 1 to 6

io::print(math::hypot(3, 4));          // 5
io::print(math::atan2(1, 1));          // ~0.785 (π / 4)
io::print(math::cbrt(27));             // 3
io::print(math::sign(-42));            // -1
```

