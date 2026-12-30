---
title: Arrays
description: Working with Arrays in fleur.
---

Arrays (technically lists) are ordered, variable-sized collections that can hold multiple types.

## Creation

You can create arrays using literal syntax or the `Array::new` and `Array::from` constructors.

:::note
Using `const` to declare an Array makes the Array itself **immutable**. You will not be able to use methods that modify the array (like `add`, `pop`, or `insert`) or use bracket assignment.
:::

```flr
const empty = [];
const numbers = [1, 2, 3];
const mixed = Array::new(1, "two", true);
const from_range = Array::from(1..3);
```

### Constructor

| Member               | Returns | Description                                                                                                             |
|:---------------------|:--------|:------------------------------------------------------------------------------------------------------------------------|
| `Array::new(...args)` | `Array` | Creates a new array with optional initial elements.                                                                     |
| `Array::from(other)`  | `Array` | Creates a new array from an existing Array, Set, or Range *(filling the array with the values of the range)*.           |

## Methods

| Member                              | Return Type   | Description                                                                                                                                                                                       |
|:------------------------------------|:--------------|:--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `Array::concat(array, other_array)` | `Array`       | Returns a new array containing elements from both arrays.                                                                                                                                         |
| `add(value)`                        | `Array`       | Appends an element to the end. Returns the array.                                                                                                                                                 |
| `insert(index, value)`              | `Array`       | Inserts an element at a specific index. Returns the array.                                                                                                                                        |
| `get(index)`                        | `Any`         | Returns the element at the index *or null if absent*.                                                                                                                                             |
| `set(index, value)`                 | `Array`       | Sets the element at the index. Returns the array.                                                                                                                                                 |
| `length()`                          | `Number`      | Returns the number of elements.                                                                                                                                                                   |
| `pop()`                             | `Any`         | Removes and returns the last element.                                                                                                                                                             |
| `shift()`                           | `Any`         | Removes and returns the first element.                                                                                                                                                            |
| `slip(index)`                       | `Any`         | Removes and returns the element at index `index`.                                                                                                                                                 |
| `contains(value)`                   | `Boolean`     | Checks if a value exists (uses deep equality).                                                                                                                                                    |
| `remove(index)`                     | `Array`       | Removes the element at the specified `index`. Returns the array.                                                                                                                                  |
| `clear()`                           | `Array`       | Removes all elements from the array. Returns the array.                                                                                                                                           |
| `index(value)`                      | `Number,Null` | Returns the index of the first element being the `value` from the array *or null if absent*.                                                                                                      |
| `first()`                           | `Any`         | Returns the first element of the array *or null if absent*.                                                                                                                                       |
| `last()`                            | `Any`         | Returns the last element of the array *or null if absent*.                                                                                                                                        |
| `slice(range)`                      | `Array`       | Mutates the array to a portion of the original array defined by a `Range`. Returns the array.                                                                                                     |
| `sliced(range)`                     | `Array`       | Returns a new array containing a portion of the original array defined by a `Range`.                                                                                                              |
| `reverse()`                         | `Array`       | Mutates the array to the original array reversed. Returns the array.                                                                                                                              |
| `reversed()`                        | `Array`       | Returns a new array being the original array reversed.                                                                                                                                            |
| `fill(value, range?)`               | `Array`       | Fills the whole array or only the specified `Range` with the provided `value`. Returns the array.                                                                                                 |
| `sort()`                            | `Array`       | Sorts the array in place in ascending order, the array must only contain one `type` that is `Number`,`String`,`Boolean` or `Range`. Returns the array.                                            |
| `sorted()`                          | `Array`       | Returns a new array being the original array sorted in ascending order, the array must only contain one `type` that is `Number`,`String`,`Boolean` or `Range`.                                    |
| `shuffle()`                         | `Array`       | Shuffles the array in place. Returns the array.                                                                                                                                                   |
| `shuffled()`                        | `Array`       | Returns a new array being a shuffled copy of the original array.                                                                                                                                  |
| `split(index)`                      | `Array`       | Replaces the array in place with a two-element array containing the elements before and from `index`. Negative indexes count from the end and are clamped to the array bounds. Returns the array. |
| `splitted(index)`                   | `Array`       | Returns a new two-element array containing the elements before and from `index`, leaving the original array untouched.                                                                            |
| `group(size)`                       | `Array`       | Splits the elements of the array directly in place into sub-arrays of a specified group `size`. `size` must be greater than 0                                                                     |
| `grouped(size)`                     | `Array`       | Returns a new array being the original array splitted into sub-arrays of a specified group `size`. `size` must be greater than 0                                                                  |
| `empty()`                           | `Boolean`     | Returns if the array is empty.                                                                                                                                                                    |  
| `collect(value, keep_idx?)`         | `Array`       | Returns an array of all the occurences of `value` found in the array. Optionally a boolean `keep_idx` can be provided that if true wraps the occurences with their indexes in a tuple.            |  
| `map(func)`                         | `Array`       | Replaces every element with the result of `func(element, index?)`. Mutates the array. Returns the array.                                                                                          |  
| `mapped(func)`                      | `Array`       | Returns a new array where every element is replaced by the result of `func(element, index?)`. The original array is left untouched.                                                               |  
| `filter(predicate)`                 | `Array`       | Keeps only the elements for which `predicate(element)` returns `true`. Mutates the array. Returns the array.                                                                                      |  
| `filtered(predicate)`               | `Array`       | Returns a new array containing only the elements for which `predicate(element)` returns `true`. The original array is left untouched.                                                             |  

:::note
The `+` operator concatenates two arrays into a new array: `[1, 2] + [3, 4]` is `[1, 2, 3, 4]`. It is equivalent to `Array::concat(array, other_array)` and leaves both arrays unchanged.
:::

:::note
`array[range]` is shorthand for `array::sliced(range)`: it returns a new array containing that portion of the array without modifying the original`.
:::

## Mapping and Filtering

The `map` and `filter` methods mutate the array in place, while `mapped` and `filtered` return a new array and leave the original untouched. Both accept a function (or lambda expression) that receives the current element. The `map` and `mapped` callbacks can optionally take a second parameter to receive the element's index: `func(element, index)`.

```flr
var numbers = [1, 2, 3, 4];

// In place: numbers becomes [2, 4, 6, 8]
numbers::map(func(n) n * 2);

// In place: numbers becomes [4, 6, 8]
numbers::filter(func(n) n > 2);

const original = [1, 2, 3, 4];

// Returns a new array: doubled is [2, 4, 6, 8]
const doubled = original::mapped(func(n) n * 2);

// With the optional index: [10, 21, 32]
const with_index = [10, 20, 30]::mapped(func(value, i) value + i);

// Returns a new array: evens is [2, 4]
const evens = original::filtered(func(n) n % 2 == 0);

io::print(original); // [1, 2, 3, 4]
```

## Bracket Syntax

You can also use bracket syntax to get and set values:

```flr
var list = [1, 2];
list::add(3);
io::print(list[0]); // 1
list[1] = 5;
```

