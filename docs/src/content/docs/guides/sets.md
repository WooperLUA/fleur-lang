---
title: Sets
description: Using the Set data structure in fleur.
---

Sets in fleur are ordered collections of unique values. They are implemented as arrays that automatically handle duplicate prevention using deep equality.

## Creation

You can create a new set using a set literal `#[...]`, `Set::new()`, or `Set::from()`.

:::note
Using `const` to declare a Set makes the Set itself **immutable**. You will not be able to use methods that modify the set (like `add`, `remove`, or `clear`). Use `var` for a mutable Set.
:::

```flr
// Create an empty set (mutable)
var my_set = Set::new();
my_set::add(1);

// Create an immutable set
const fixed_set = Set::new(1, 2, 3);
// fixed_set::add(4); // This will cause a runtime error

// Set literal syntax
const literal_set = #[1, 2, 3];
const deduplicated = #[1, 2, 1, 3]; // Set(1, 2, 3)

// Create a set from a range
const from_range = Set::from(1..3); // Set(1, 2, 3)
```

### Constructor

| Member             | Returns | Description                                                                                                       |
|:-------------------|:--------|:------------------------------------------------------------------------------------------------------------------|
| `Set::new(...args)` | `Set`   | Creates a new set with optional initial elements.                                                                 |
| `Set::from(other)`  | `Set`   | Creates a new set from an existing Array, Set, or Range *(filling the set with the values of the range)*.         |

## Methods

| Member                                | Return Type   | Description                                                                                                                                                     |
|:--------------------------------------|:--------------|:----------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `Set::concat(set, other_set)`         | `Set`         | Returns a new set containing elements from both sets.                                                                                                           |
| `add(value)`                          | `Set`         | Adds a value to the set if it doesn't already exist. Returns the set.                                                                                           |
| `remove(value)`                       | `Set`         | Removes a value from the set. Returns the set.                                                                                                                  |
| `clear()`                             | `Set`         | Removes all elements from the set. Returns the set.                                                                                                             |
| `contains(value)`                     | `Boolean`     | Returns `true` if the value is in the set.                                                                                                                      |
| `length()`                            | `Number`      | Returns the number of elements in the set.                                                                                                                      |
| `index(value)`                        | `Number,Null` | Returns the index of the value in the set (since fleur sets are ordered).                                                                                       |
| `first()`                             | `Any`         | Returns the first element of the set *or null if absent*.                                                                                                       |
| `last()`                              | `Any`         | Returns the last element of the set *or null if absent*.                                                                                                        |
| `get(index)`                          | `Any`         | Returns the element at the specified index *or null if absent*.                                                                                                 |
| `set(index, value)`                   | `Set`         | Updates the value at the specified index (ensuring uniqueness). Returns the set.                                                                                |
| `insert(index, value)`                | `Set`         | Inserts a value at a specific index. Returns the set.                                                                                                           |
| `pop()`                               | `Any`         | Removes and returns the last element.                                                                                                                           |
| `shift()`                             | `Any`         | Removes and returns the first element.                                                                                                                          |
| `slip(index)`                         | `Any`         | Removes and returns the element at index `index`.                                                                                                                 |
| `slice(range)`                        | `Set`         | Mutates the set to a portion of the original set defined by a `Range`. Returns the set.                                                                         |
| `sliced(range)`                       | `Set`         | Returns a new set containing a portion of the original set defined by a `Range`.                                                                                |
| `reverse()`                           | `Set`         | Mutates the set to the original set reversed. Returns the set.                                                                                                  |
| `reversed()`                          | `Set`         | Returns a new set being the original set reversed.                                                                                                              |
| `sort()`                              | `Set`         | Sorts the set in place in ascending order, the set must only contain one `type` that is `Number`,`String`,`Boolean` or `Range`. Returns the set.                |
| `sorted()`                            | `Set`         | Returns a new set being the original set sorted in ascending order, the set must only contain one `type` that is `Number`,`String`,`Boolean` or `Range`.        |
| `shuffle()`                           | `Set`         | Shuffles the set in place. Returns the set.                                                                                                                    |
| `shuffled()`                          | `Set`         | Returns a new set being a shuffled copy of the original set.                                                                                                  |
| `split(index)`                        | `Set`         | Replaces the set in place with a two-element set containing the elements before and from `index`. Negative indexes count from the end and are clamped to the set bounds. Returns the set. |
| `splitted(index)`                     | `Set`         | Returns a new two-element set containing the elements before and from `index`, leaving the original set untouched.                                             |
| `group(size)`                         | `Set`         | Splits the elements of the set directly in place into sub-sets of a specified group `size`. `size` must be greater than 0                                       |
| `grouped(size)`                       | `Set`         | Returns a new set being the original set splitted into sub-sets of a specified group `size`. `size` must be greater than 0                                      |
| `empty()`                             | `Boolean`     | Returns if the set is empty.                                                                                                                                    |  
| `map(func)`                           | `Set`         | Replaces every element with the result of `func(element, index?)`, then removes any duplicates. Mutates the set. Returns the set.                                |  
| `mapped(func)`                        | `Set`         | Returns a new set where every element is replaced by the result of `func(element, index?)`, with duplicates removed. The original set is left untouched.         |  
| `filter(predicate)`                   | `Set`         | Keeps only the elements for which `predicate(element)` returns `true`. Mutates the set. Returns the set.                                                        |  
| `filtered(predicate)`                 | `Set`         | Returns a new set containing only the elements for which `predicate(element)` returns `true`. The original set is left untouched.                               |  

:::note
The `+` operator concatenates two sets into a new set, removing duplicates: `Set::new(1, 2) + Set::new(2, 3)` is `Set(1, 2, 3)`. It is equivalent to `Set::concat(set, other_set)` and leaves both sets unchanged.
:::

:::note
`set[range]` is shorthand for `set::sliced(range)`: it returns a new set containing that portion of the set without modifying the original.
:::

:::note
The `map` and `mapped` callbacks can optionally take a second parameter to receive the element's index: `func(element, index)`.
:::
