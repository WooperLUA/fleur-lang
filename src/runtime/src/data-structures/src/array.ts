import {
    type ArrayValue,
    type BooleanValue, type FunctionValue,
    type NativeFunctionValue,
    type NumberValue,
    type RangeValue,
    type RuntimeValue,
    RuntimeValueType,
    type StringValue,
    type StructValue,
} from "@types";
import {
    call_fleur_function,
    call_fleur_function_with_index,
    check_arg_type,
    check_args_length,
    check_mutability,
    get_range_iteration,
    is_equal,
    throw_exception,
} from "@utils";

export const array: StructValue = {
    type:       RuntimeValueType.Struct,
    identifier: "Array",
    properties: new Map<string, RuntimeValue>(),
    methods:    new Map<string, any>([
        [
            "new",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          return {
                              type:     RuntimeValueType.Array,
                              elements: [...args],
                          } as ArrayValue;
                      },
            } as NativeFunctionValue,
        ],
        [
            "from",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "Array::from");
                          check_arg_type(args[0]!, [RuntimeValueType.Range, RuntimeValueType.Array, RuntimeValueType.Set], "Array::from");

                          let elements: RuntimeValue[] = [];
                          const arg = args[0]!;

                          switch (arg.type)
                          {
                              case RuntimeValueType.Range:
                              {
                                  const {start, end, step, epsilon} = get_range_iteration(arg as RangeValue, "Array::from");

                                  for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
                                  {
                                      elements.push({type: RuntimeValueType.Number, value: i});
                                  }
                                  break;
                              }
                              case RuntimeValueType.Array:
                              case RuntimeValueType.Set:
                              {
                                  const arr = arg as ArrayValue;
                                  elements = Array.from(arr.elements);
                                  break;
                              }
                          }

                          return {
                              type:     RuntimeValueType.Array,
                              elements: elements,
                          } as ArrayValue;
                      }
            }
        ],
        [
            "add",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::add");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::add");
                               check_mutability(args[0]!, "<array>::add");

                               const arr = args[0] as ArrayValue;
                               arr.elements.push(args[1]!);

                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "remove",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::remove");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::remove");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<array>::remove");
                               check_mutability(args[0]!, "<array>::remove");

                               const arr = args[0] as ArrayValue;
                               const index = (args[1] as NumberValue).value;

                               if (index >= 0 && index < arr.elements.length)
                               {
                                   arr.elements.splice(index, 1);
                               }

                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "length",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::length");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::length");

                               const arr = args[0] as ArrayValue;
                               return {
                                   type:  RuntimeValueType.Number,
                                   value: arr.elements.length
                               } as NumberValue;
                           },
            } as NativeFunctionValue,
        ],
        [
            "clear",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::clear");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::clear");
                               check_mutability(args[0]!, "<array>::clear");

                               const arr = args[0] as ArrayValue;
                               arr.elements.length = 0;

                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "pop",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::pop");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::pop");
                               check_mutability(args[0]!, "<array>::pop");

                               const arr = args[0] as ArrayValue;
                               const val = arr.elements.pop();

                               return val ?? {type: RuntimeValueType.Null, value: null};
                           },
            } as NativeFunctionValue,
        ],
        [
            "shift",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::shift");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::shift");
                               check_mutability(args[0]!, "<array>::shift");

                               const arr = args[0] as ArrayValue;
                               const val = arr.elements.shift();

                               return val ?? {type: RuntimeValueType.Null, value: null};
                           },
            } as NativeFunctionValue,
        ],
        [
            "slip",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::slip");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::slip");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<array>::slip");
                               check_mutability(args[0]!, "<array>::slip");

                               const arr = args[0] as ArrayValue;
                               const idx = (args[1] as NumberValue).value;
                               let value = null;
                               if (idx >= 0 && idx < arr.elements.length)
                               {
                                   value = arr.elements[idx];
                                   arr.elements.splice(idx, 1);
                               }

                               return value ?? {type: RuntimeValueType.Null, value: null};
                           },
            } as NativeFunctionValue,
        ],
        [
            "index",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::index");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::index");

                               const arr = args[0] as ArrayValue;
                               const target = args[1]!;

                               const foundIndex = arr.elements.findIndex((el) => is_equal(el, target));

                               if (foundIndex !== -1)
                               {
                                   return {
                                       type:  RuntimeValueType.Number,
                                       value: foundIndex
                                   } as NumberValue;
                               }

                               return {type: RuntimeValueType.Null, value: null};
                           },
            } as NativeFunctionValue,
        ],
        [
            "first",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::first");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::first");

                               const arr = args[0] as ArrayValue;
                               const val = arr.elements[0];

                               return val ?? {type: RuntimeValueType.Null, value: null};
                           },
            } as NativeFunctionValue,
        ],
        [
            "last",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::last");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::last");

                               const arr = args[0] as ArrayValue;
                               const val = arr.elements[arr.elements.length - 1];

                               return val ?? {type: RuntimeValueType.Null, value: null};
                           },
            } as NativeFunctionValue,
        ],
        [
            "insert",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 3, "<array>::insert");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::insert");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<array>::insert");
                               check_mutability(args[0]!, "<array>::insert");

                               const arr = args[0] as ArrayValue;
                               const index = (args[1] as NumberValue).value;

                               arr.elements.splice(index, 0, args[2]!);
                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "get",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::get");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::get");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<array>::get");

                               const array = args[0] as ArrayValue;
                               const index = (args[1] as NumberValue).value;
                               const val = array.elements[index];
                               return val ?? {type: RuntimeValueType.Null, value: null};
                           },
            } as NativeFunctionValue,
        ],
        [
            "set",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 3, "<array>::set");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::set");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<array>::set");
                               check_mutability(args[0]!, "<array>::set");

                               const array = args[0] as ArrayValue;
                               const index = (args[1] as NumberValue).value;
                               array.elements[index] = args[2]!;

                               return array;
                           },
            } as NativeFunctionValue,
        ],
        [
            "contains",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::contains");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::contains");

                               const arr = args[0] as ArrayValue;
                               const target = args[1]!;

                               const found = arr.elements.some((el) => is_equal(el, target));
                               return {
                                   type:  RuntimeValueType.Boolean,
                                   value: found,
                               } as BooleanValue;
                           },
            } as NativeFunctionValue,
        ],
        [
            "concat",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "Array::concat");
                          check_arg_type(args[0]!, RuntimeValueType.Array, "Array::concat");
                          check_arg_type(args[1]!, RuntimeValueType.Array, "Array::concat");

                          const arr1 = args[0] as ArrayValue;
                          const arr2 = args[1] as ArrayValue;

                          return {
                              type:     RuntimeValueType.Array,
                              elements: [...arr1.elements, ...arr2.elements],
                          } as ArrayValue;
                      },
            } as NativeFunctionValue,
        ],
        [
            "slice",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::slice");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::slice");
                               check_arg_type(args[1]!, RuntimeValueType.Range, "<array>::slice");
                               check_mutability(args[0]!, "<array>::slice", "Use ::sliced for immutable arrays");

                               const arr = args[0] as ArrayValue;
                               const range = args[1] as RangeValue;

                               const {start: startVal, end: endVal, step, epsilon} = get_range_iteration(range, "<array>::slice");

                               const len = arr.elements.length;

                               const start = startVal < 0 ? len + startVal : startVal;
                               const end = endVal < 0 ? len + endVal : endVal;

                               const elements: RuntimeValue[] = [];

                               for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
                               {
                                   if (i >= 0 && i < len)
                                   {
                                       elements.push(arr.elements[i]!);
                                   }
                               }

                               arr.elements = elements;

                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "sliced",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::sliced");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::sliced");
                               check_arg_type(args[1]!, RuntimeValueType.Range, "<array>::sliced");

                               const arr = args[0] as ArrayValue;
                               const range = args[1] as RangeValue;

                               const {start: startVal, end: endVal, step, epsilon} = get_range_iteration(range, "<array>::sliced");

                               const len = arr.elements.length;

                               const start = startVal < 0 ? len + startVal : startVal;
                               const end = endVal < 0 ? len + endVal : endVal;

                               const elements: RuntimeValue[] = [];

                               for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
                               {
                                   if (i >= 0 && i < len)
                                   {
                                       elements.push(arr.elements[i]!);
                                   }
                               }

                               return {
                                   type:     RuntimeValueType.Array,
                                   elements: elements,
                               } as ArrayValue;
                           },
            } as NativeFunctionValue,
        ],
        [
            "reverse",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::reverse");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::reverse");
                               check_mutability(args[0]!, "<array>::reverse", "Use ::reversed for immutable arrays");

                               const arr = (args[0] as ArrayValue);
                               arr.elements.reverse();

                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "reversed",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::reversed");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::reversed");

                               const arr = (args[0] as ArrayValue);

                               return {
                                   type:     RuntimeValueType.Array,
                                   elements: [...arr.elements].reverse(),
                               } as ArrayValue;
                           },
            } as NativeFunctionValue,
        ],
        [
            "fill",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, [2, 3], "<array>::fill");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::fill");
                               check_mutability(args[0]!, "<array>::fill");

                               const arr = (args[0] as ArrayValue);
                               const fill_value = args[1] as RuntimeValue;
                               const range = (args[2] as RangeValue) ?? null;
                               if (range)
                               {
                                   const start = (range.start as NumberValue).value;
                                   const end = (range.end as NumberValue).value;
                                   arr.elements.fill(fill_value, start, end);
                               }
                               else
                               {
                                   arr.elements.fill(fill_value)
                               }

                               return arr
                           },
            } as NativeFunctionValue,
        ],
        [
            "sort",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::sort");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::sort");
                               check_mutability(args[0]!, "<array>::sort", "Use ::sorted for immutable arrays");

                               const arr = args[0] as ArrayValue;
                               let arr_type = null
                               for (const el of arr.elements)
                               {
                                   if (arr_type != null && arr_type != el.type) return throw_exception({
                                       type:    "Runtime",
                                       message: "Array must have only one type of values to be sorted"
                                   })
                                   arr_type = el.type
                               }

                               switch (arr_type)
                               {
                                   case RuntimeValueType.Number:
                                   {
                                       const array = arr.elements as NumberValue[];
                                       arr.elements = array.sort((a, b) => a.value - b.value);
                                       break;
                                   }
                                   case RuntimeValueType.String:
                                   {
                                       const array = arr.elements as StringValue[];
                                       arr.elements = array.sort((a, b) => a.value.localeCompare(b.value));
                                       break;
                                   }
                                   case RuntimeValueType.Boolean:
                                   {
                                       const array = arr.elements as BooleanValue[];
                                       // @ts-ignore ts bullshit i dont want to have to deal with
                                       arr.elements = array.sort((a, b) => a.value - b.value);
                                       break;
                                   }
                                   case RuntimeValueType.Range:
                                   {
                                       const array = arr.elements as RangeValue[];
                                       arr.elements = array.sort((a, b) =>
                                       {
                                           const a_start = (a.start as NumberValue).value;
                                           const b_start = (b.start as NumberValue).value;
                                           const a_end = (a.end as NumberValue).value;
                                           const b_end = (b.end as NumberValue).value;

                                           if (a_start !== b_start)
                                           {
                                               return a_start - b_start;
                                           }

                                           return a_end - b_end;
                                       });
                                       break;
                                   }
                                   default:
                                   {
                                       return throw_exception({
                                           type:    "Runtime",
                                           message: "You can only sort Arrays by Number, String, Booleans or Ranges"
                                       })
                                   }
                               }

                               return arr
                           },
            } as NativeFunctionValue,
        ],
        [
            "sorted",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::sorted");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::sorted");

                               const arr = args[0] as ArrayValue;
                               let new_array = [];
                               let arr_type = null
                               for (const el of arr.elements)
                               {
                                   if (arr_type != null && arr_type != el.type) return throw_exception({
                                       type:    "Runtime",
                                       message: "Array must have only one type of values to be sorted"
                                   })
                                   arr_type = el.type
                               }

                               switch (arr_type)
                               {
                                   case RuntimeValueType.Number:
                                   {
                                       const array = [...arr.elements as NumberValue[]];
                                       new_array = array.sort((a, b) => a.value - b.value);
                                       break;
                                   }
                                   case RuntimeValueType.String:
                                   {
                                       const array = [...arr.elements as StringValue[]];
                                       new_array = array.sort((a, b) => a.value.localeCompare(b.value));
                                       break;
                                   }
                                   case RuntimeValueType.Boolean:
                                   {
                                       const array = [...arr.elements as BooleanValue[]];
                                       // @ts-ignore ts bullshit i dont want to have to deal with
                                       new_array = array.sort((a, b) => a.value - b.value);
                                       break;
                                   }
                                   case RuntimeValueType.Range:
                                   {
                                       const array = [...arr.elements as RangeValue[]];
                                       new_array = array.sort((a, b) =>
                                       {
                                           const a_start = (a.start as NumberValue).value;
                                           const b_start = (b.start as NumberValue).value;
                                           const a_end = (a.end as NumberValue).value;
                                           const b_end = (b.end as NumberValue).value;

                                           if (a_start !== b_start)
                                           {
                                               return a_start - b_start;
                                           }

                                           return a_end - b_end;
                                       });
                                       break;
                                   }
                                   default:
                                   {
                                       return throw_exception({
                                           type:    "Runtime",
                                           message: "You can only sort Arrays by Number, String, Booleans or Ranges"
                                       })
                                   }
                               }

                               return {
                                   type:     RuntimeValueType.Array,
                                   elements: new_array
                               } as ArrayValue;
                           },
            } as NativeFunctionValue,
        ],
        [
            "shuffle",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::shuffle");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::shuffle");
                               check_mutability(args[0]!, "<array>::shuffle", "Use ::shuffled for immutable arrays");

                               const arr = args[0] as ArrayValue;

                               for (let i = arr.elements.length - 1; i > 0; i--)
                               {
                                   const j = Math.floor(Math.random() * (i + 1));
                                   const tmp = arr.elements[i]!;
                                   arr.elements[i] = arr.elements[j]!;
                                   arr.elements[j] = tmp;
                               }

                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "shuffled",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::shuffled");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::shuffled");

                               const arr = args[0] as ArrayValue;
                               const elements = [...arr.elements];

                               for (let i = elements.length - 1; i > 0; i--)
                               {
                                   const j = Math.floor(Math.random() * (i + 1));
                                   const tmp = elements[i]!;
                                   elements[i] = elements[j]!;
                                   elements[j] = tmp;
                               }

                               return {
                                   type:     RuntimeValueType.Array,
                                   elements: elements,
                               } as ArrayValue;
                           },
            } as NativeFunctionValue,
        ],
        [
            "split",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::split");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::split");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<array>::split");
                               check_mutability(args[0]!, "<array>::split", "Use ::splitted for immutable arrays");

                               const arr = args[0] as ArrayValue;
                               let index = Math.trunc((args[1] as NumberValue).value);
                               if (index < 0) index += arr.elements.length;
                               index = Math.max(0, Math.min(index, arr.elements.length));

                               arr.elements = [
                                   {
                                       type:     RuntimeValueType.Array,
                                       elements: arr.elements.slice(0, index),
                                   } as ArrayValue,
                                   {
                                       type:     RuntimeValueType.Array,
                                       elements: arr.elements.slice(index),
                                   } as ArrayValue,
                               ];

                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "splitted",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::splitted");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::splitted");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<array>::splitted");

                               const arr = args[0] as ArrayValue;
                               let index = Math.trunc((args[1] as NumberValue).value);
                               if (index < 0) index += arr.elements.length;
                               index = Math.max(0, Math.min(index, arr.elements.length));

                               return {
                                   type:     RuntimeValueType.Array,
                                   elements: [
                                       {
                                           type:     RuntimeValueType.Array,
                                           elements: arr.elements.slice(0, index),
                                       } as ArrayValue,
                                       {
                                           type:     RuntimeValueType.Array,
                                           elements: arr.elements.slice(index),
                                       } as ArrayValue,
                                   ],
                               } as ArrayValue;
                           },
            } as NativeFunctionValue,
        ],
        [
            "group",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::group");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::group");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<array>::group");
                               check_mutability(args[0]!, "<array>::group", "Use ::grouped for immutable arrays");

                               const arr = (args[0] as ArrayValue);
                               const group_size = (args[1] as NumberValue).value;

                               if (group_size <= 0)
                               {
                                   return throw_exception({
                                       type:    "Runtime",
                                       message: "Group size must be greater than 0"
                                   });
                               }

                               const grouped_array: RuntimeValue[] = [];
                               let group_buffer: Array<RuntimeValue> = [];

                               for (const el of arr.elements)
                               {
                                   if (group_buffer.length === group_size)
                                   {
                                       grouped_array.push({
                                           type:     RuntimeValueType.Array,
                                           elements: group_buffer,
                                       } as ArrayValue);
                                       group_buffer = [];
                                   }
                                   group_buffer.push(el);
                               }

                               if (group_buffer.length > 0)
                               {
                                   grouped_array.push({
                                       type:     RuntimeValueType.Array,
                                       elements: group_buffer,
                                   } as ArrayValue);
                               }

                               arr.elements = grouped_array;

                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "grouped",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::grouped");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::grouped");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<array>::grouped");

                               const arr = (args[0] as ArrayValue);
                               const group_size = (args[1] as NumberValue).value;

                               if (group_size <= 0)
                               {
                                   return throw_exception({
                                       type:    "Runtime",
                                       message: "Group size must be greater than 0"
                                   });
                               }

                               const grouped_array: RuntimeValue[] = [];
                               let group_buffer: Array<RuntimeValue> = [];

                               for (const el of arr.elements)
                               {
                                   if (group_buffer.length === group_size)
                                   {
                                       grouped_array.push({
                                           type:     RuntimeValueType.Array,
                                           elements: group_buffer,
                                       } as ArrayValue);
                                       group_buffer = [];
                                   }
                                   group_buffer.push(el);
                               }

                               if (group_buffer.length > 0)
                               {
                                   grouped_array.push({
                                       type:     RuntimeValueType.Array,
                                       elements: group_buffer,
                                   } as ArrayValue);
                               }

                               return {
                                   type:     RuntimeValueType.Array,
                                   elements: grouped_array,
                               } as ArrayValue;
                           },
            } as NativeFunctionValue,
        ],
        [
            "empty",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 1, "<array>::empty");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::empty");

                               const arr = args[0] as ArrayValue;

                               return {type: RuntimeValueType.Boolean, value: arr.elements.length === 0};
                           },
            } as NativeFunctionValue,
        ],
        [
            "collect",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, [2, 3], "<array>::collect");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::collect");

                               const arr = args[0] as ArrayValue;
                               const target = args[1]!;

                               let keep_idx = false;

                               if (args.length > 2)
                               {
                                   check_arg_type(args[2]!, RuntimeValueType.Boolean, "<array>::collect");
                                   keep_idx = (args[2]! as BooleanValue).value ?? false;
                               }

                               let res: RuntimeValue[];

                               if (keep_idx)
                               {
                                   res = arr.elements
                                            .map((el, index) => ({
                                                type:     RuntimeValueType.Array,
                                                elements: [el, {
                                                    type:  RuntimeValueType.Number,
                                                    value: index
                                                } as NumberValue],
                                            } as ArrayValue))
                                            .filter(pair => is_equal(pair.elements[0]!, target));
                               }
                               else
                               {
                                   res = arr.elements.filter(el => is_equal(el, target));
                               }

                               return {type: RuntimeValueType.Array, elements: res} as ArrayValue;
                           },
            } as NativeFunctionValue,
        ],
        [
            "map",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::map");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::map");
                               check_arg_type(args[1]!, [RuntimeValueType.Function, RuntimeValueType.NativeFunction], "<array>::map");
                               check_mutability(args[0]!, "<array>::map", "Use ::mapped for immutable arrays");

                               const arr = args[0] as ArrayValue;
                               const func = args[1] as FunctionValue | NativeFunctionValue;

                               for (let i = 0; i < arr.elements.length; i++)
                               {
                                   arr.elements[i] = call_fleur_function_with_index(func, arr.elements[i]!, i);
                               }
                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "mapped",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::mapped");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::mapped");
                               check_arg_type(args[1]!, [RuntimeValueType.Function, RuntimeValueType.NativeFunction], "<array>::mapped");

                               const arr = args[0] as ArrayValue;
                               const func = args[1] as FunctionValue | NativeFunctionValue;

                               const new_elements: RuntimeValue[] = [];
                               for (let i = 0; i < arr.elements.length; i++)
                               {
                                   new_elements.push(call_fleur_function_with_index(func, arr.elements[i]!, i));
                               }

                               return {
                                   type:     RuntimeValueType.Array,
                                   elements: new_elements
                               } as ArrayValue;
                           },
            } as NativeFunctionValue,
        ],
        [
            "filter",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::filter");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::filter");
                               check_arg_type(args[1]!, [RuntimeValueType.Function, RuntimeValueType.NativeFunction], "<array>::filter");
                               check_mutability(args[0]!, "<array>::filter", "Use ::filtered for immutable arrays");

                               const arr = args[0] as ArrayValue;
                               const predicate = args[1] as FunctionValue | NativeFunctionValue;

                               const filtered_elements: RuntimeValue[] = [];

                               for (const element of arr.elements)
                               {
                                   const result = call_fleur_function(predicate, [element]);
                                   if (result.type === RuntimeValueType.Boolean && (result as BooleanValue).value)
                                   {
                                       filtered_elements.push(element);
                                   }
                               }

                               arr.elements = filtered_elements;
                               return arr;
                           },
            } as NativeFunctionValue,
        ],
        [
            "filtered",
            {
                type:      RuntimeValueType.NativeFunction,
                is_method: true,
                call:      (args: RuntimeValue[]) =>
                           {
                               check_args_length(args, 2, "<array>::filtered");
                               check_arg_type(args[0]!, RuntimeValueType.Array, "<array>::filtered");
                               check_arg_type(args[1]!, [RuntimeValueType.Function, RuntimeValueType.NativeFunction], "<array>::filtered");

                               const arr = args[0] as ArrayValue;
                               const predicate = args[1] as FunctionValue | NativeFunctionValue;

                               const filtered_elements: RuntimeValue[] = [];

                               for (const element of arr.elements)
                               {
                                   const result = call_fleur_function(predicate, [element]);
                                   if (result.type === RuntimeValueType.Boolean && (result as BooleanValue).value)
                                   {
                                       filtered_elements.push(element);
                                   }
                               }

                               return {
                                   type:     RuntimeValueType.Array,
                                   elements: filtered_elements
                               } as ArrayValue;
                           },
            } as NativeFunctionValue,
        ],
    ]),
};