import {
    type ArrayValue,
    type BooleanValue, type FunctionValue,
    type NativeFunctionValue,
    type NumberValue,
    type RangeValue,
    type RuntimeValue,
    RuntimeValueType,
    type SetValue,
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

export const set: StructValue = {
    type:       RuntimeValueType.Struct,
    identifier: "Set",
    properties: new Map<string, RuntimeValue>(),
    methods:    new Map<string, any>([
        [
            "new",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          const set: any[] = []

                          for (const arg of args)
                          {
                              const exists = set.some((el) => is_equal(el, arg));
                              if (!exists)
                              {
                                  set.push(arg);
                              }
                          }
                          return {
                              type:     RuntimeValueType.Set,
                              elements: set,
                          } as SetValue;
                      },
            } as NativeFunctionValue,
        ],
        [
            "from",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 1, "Set::from");
                          check_arg_type(args[0]!, [RuntimeValueType.Range, RuntimeValueType.Set, RuntimeValueType.Array], "Set::from");

                          let elements: RuntimeValue[] = [];
                          const arg = args[0]!;

                          switch (arg.type)
                          {
                              case RuntimeValueType.Range:
                              {
                                  const {start, end, step, epsilon} = get_range_iteration(arg as RangeValue, "Set::from");

                                  for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
                                  {
                                      const value: RuntimeValue = {type: RuntimeValueType.Number, value: i};
                                      const exists = elements.some((el) => is_equal(el, value));
                                      if (!exists)
                                      {
                                          elements.push(value);
                                      }
                                  }
                                  break;
                              }
                              case RuntimeValueType.Array:
                              {
                                  const arr = arg as ArrayValue;
                                  elements = arr.elements.filter((el, i, self) =>
                                      self.findIndex((e) => is_equal(e, el)) === i
                                  );
                                  break
                              }
                              case RuntimeValueType.Set:
                              {
                                  const arr = arg as SetValue;
                                  elements = Array.from(arr.elements);
                              }
                          }

                          return {
                              type:     RuntimeValueType.Set,
                              elements: elements,
                          } as SetValue;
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
                               check_args_length(args, 2, "<set>::add");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::add");
                               check_mutability(args[0]!, "<set>::add");

                               const s = args[0] as SetValue;
                               const val = args[1]!;
                               const exists = s.elements.some((el) => is_equal(el, val));
                               if (!exists)
                               {
                                   s.elements.push(val);
                               }
                               return s;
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
                               check_args_length(args, 2, "<set>::remove");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::remove");
                               check_mutability(args[0]!, "<set>::remove");

                               const s = args[0] as SetValue;
                               const val = args[1]!;
                               const index = s.elements.findIndex((el) => is_equal(el, val));
                               if (index !== -1)
                               {
                                   s.elements.splice(index, 1);
                               }
                               return s;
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
                               check_args_length(args, 2, "<set>::get");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::get");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<set>::get");

                               const set = args[0] as SetValue;
                               const index = (args[1] as NumberValue).value;
                               const val = set.elements[index];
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
                               check_args_length(args, 3, "<set>::set");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::set");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<set>::set");
                               check_mutability(args[0]!, "<set>::set");

                               const set = args[0] as SetValue;
                               const index = (args[1] as NumberValue).value;
                               set.elements[index] = args[2]!;

                               return set;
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
                               check_args_length(args, 2, "<set>::contains");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::contains");
                               const s = args[0] as SetValue;
                               const val = args[1]!;
                               const found = s.elements.some((el) => is_equal(el, val));
                               return {
                                   type:  RuntimeValueType.Boolean,
                                   value: found,
                               } as BooleanValue;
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
                               check_args_length(args, 1, "<set>::length");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::length");
                               const s = args[0] as SetValue;
                               return {
                                   type:  RuntimeValueType.Number,
                                   value: s.elements.length,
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
                               check_args_length(args, 1, "<set>::clear");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::clear");
                               check_mutability(args[0]!, "<set>::clear");

                               const s = args[0] as SetValue;
                               s.elements.length = 0;
                               return s;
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
                               check_args_length(args, 1, "<set>::pop");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::pop");
                               check_mutability(args[0]!, "<set>::pop");

                               const set = args[0] as SetValue;
                               const val = set.elements.pop();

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
                               check_args_length(args, 1, "<set>::shift");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::shift");
                               check_mutability(args[0]!, "<set>::shift");

                               const set = args[0] as SetValue;
                               const val = set.elements.shift();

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
                               check_args_length(args, 2, "<set>::slip");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::slip");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<set>::slip");
                               check_mutability(args[0]!, "<set>::slip");

                               const set = args[0] as SetValue;
                               const idx = (args[1] as NumberValue).value;
                               let value = null;
                               if (idx >= 0 && idx < set.elements.length)
                               {
                                   value = set.elements[idx];
                                   set.elements.splice(idx, 1);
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
                               check_args_length(args, 2, "<set>::index");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::index");

                               const set = args[0] as SetValue;
                               const target = args[1]!;

                               const foundIndex = set.elements.findIndex((el) => is_equal(el, target));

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
                               check_args_length(args, 1, "<set>::first");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::first");

                               const set = args[0] as SetValue;
                               const val = set.elements[0];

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
                               check_args_length(args, 1, "<set>::last");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::last");

                               const set = args[0] as SetValue;
                               const val = set.elements[set.elements.length - 1];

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
                               check_args_length(args, 3, "<set>::insert");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::insert");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<set>::insert");
                               check_mutability(args[0]!, "<set>::insert");

                               const set = args[0] as SetValue;
                               const index = (args[1] as NumberValue).value;
                               const val = args[2]!;

                               const exists = set.elements.some((el) => is_equal(el, val));
                               if (!exists)
                               {
                                   set.elements.splice(index, 0, args[2]!);
                               }

                               return set;
                           },
            } as NativeFunctionValue,
        ],
        [
            "concat",
            {
                type: RuntimeValueType.NativeFunction,
                call: (args: RuntimeValue[]) =>
                      {
                          check_args_length(args, 2, "Set::concat");
                          check_arg_type(args[0]!, RuntimeValueType.Set, "Set::concat");
                          check_arg_type(args[1]!, RuntimeValueType.Set, "Set::concat");

                          const arr1 = args[0] as SetValue;
                          const arr2 = args[1] as SetValue;

                          const combined = [...arr1.elements, ...arr2.elements];
                          const unique = combined.filter((el, i, self) =>
                              self.findIndex((e) => is_equal(e, el)) === i
                          );
                          return {type: RuntimeValueType.Set, elements: unique} as SetValue;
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
                               check_args_length(args, 2, "<set>::slice");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::slice");
                               check_arg_type(args[1]!, RuntimeValueType.Range, "<set>::slice");
                               check_mutability(args[0]!, "<set>::slice", "Use ::sliced for immutable sets");

                               const set = args[0] as SetValue;
                               const range = args[1] as RangeValue;

                               const {start: startVal, end: endVal, step, epsilon} = get_range_iteration(range, "<set>::slice");

                               const len = set.elements.length;

                               const start = startVal < 0 ? len + startVal : startVal;
                               const end = endVal < 0 ? len + endVal : endVal;

                               const elements: RuntimeValue[] = [];

                               for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
                               {
                                   if (i >= 0 && i < len)
                                   {
                                       elements.push(set.elements[i]!);
                                   }
                               }

                               set.elements = elements;

                               return set;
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
                               check_args_length(args, 2, "<set>::sliced");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::sliced");
                               check_arg_type(args[1]!, RuntimeValueType.Range, "<set>::sliced");

                               const set = args[0] as SetValue;
                               const range = args[1] as RangeValue;

                               const {start: startVal, end: endVal, step, epsilon} = get_range_iteration(range, "<set>::sliced");

                               const len = set.elements.length;

                               const start = startVal < 0 ? len + startVal : startVal;
                               const end = endVal < 0 ? len + endVal : endVal;

                               const elements: RuntimeValue[] = [];

                               for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
                               {
                                   if (i >= 0 && i < len)
                                   {
                                       elements.push(set.elements[i]!);
                                   }
                               }

                               return {
                                   type:     RuntimeValueType.Set,
                                   elements: elements,
                               } as SetValue;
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
                               check_args_length(args, 1, "<set>::reverse");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::reverse");
                               check_mutability(args[0]!, "<set>::reverse", "Use ::reversed for immutable sets");

                               const set = (args[0] as SetValue);
                               set.elements.reverse();

                               return set;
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
                               check_args_length(args, 1, "<set>::reversed");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::reversed");

                               const set = (args[0] as SetValue);

                               return {
                                   type:     RuntimeValueType.Set,
                                   elements: [...set.elements].reverse(),
                               } as SetValue;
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
                               check_args_length(args, 1, "<set>::sort");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::sort");
                               check_mutability(args[0]!, "<set>::sort", "Use ::sorted for immutable sets");

                               const set = args[0] as SetValue;
                               let set_type = null
                               for (const el of set.elements)
                               {
                                   if (set_type != null && set_type != el.type) return throw_exception({
                                       type:    "Runtime",
                                       message: "Set must have only one type of values to be sorted"
                                   })
                                   set_type = el.type
                               }

                               switch (set_type)
                               {
                                   case RuntimeValueType.Number:
                                   {
                                       const set_alt = set.elements as NumberValue[];
                                       set.elements = set_alt.sort((a, b) => a.value - b.value);
                                       break;
                                   }
                                   case RuntimeValueType.String:
                                   {
                                       const set_alt = set.elements as StringValue[];
                                       set.elements = set_alt.sort((a, b) => a.value.localeCompare(b.value));
                                       break;
                                   }
                                   case RuntimeValueType.Boolean:
                                   {
                                       const set_alt = set.elements as BooleanValue[];
                                       // @ts-ignore ts bullshit i dont want to have to deal with
                                       set.elements = set_alt.sort((a, b) => a.value - b.value);
                                       break;
                                   }
                                   case RuntimeValueType.Range:
                                   {
                                       const set_alt = set.elements as RangeValue[];
                                       set.elements = set_alt.sort((a, b) =>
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
                                           message: "You can only sort Sets by Number, String, Booleans or Ranges"
                                       })
                                   }
                               }

                               return set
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
                               check_args_length(args, 1, "<set>::sorted");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::sorted");

                               const set = args[0] as SetValue;
                               let new_set = [];
                               let set_type = null
                               for (const el of set.elements)
                               {
                                   if (set_type != null && set_type != el.type) return throw_exception({
                                       type:    "Runtime",
                                       message: "Set must have only one type of values to be sorted"
                                   })
                                   set_type = el.type
                               }

                               switch (set_type)
                               {
                                   case RuntimeValueType.Number:
                                   {
                                       const set_alt = [...set.elements as NumberValue[]];
                                       new_set = set_alt.sort((a, b) => a.value - b.value);
                                       break;
                                   }
                                   case RuntimeValueType.String:
                                   {
                                       const set_alt = [...set.elements as StringValue[]];
                                       new_set = set_alt.sort((a, b) => a.value.localeCompare(b.value));
                                       break;
                                   }
                                   case RuntimeValueType.Boolean:
                                   {
                                       const set_alt = [...set.elements as BooleanValue[]];
                                       // @ts-ignore ts bullshit i dont want to have to deal with
                                       new_set = set_alt.sort((a, b) => a.value - b.value);
                                       break;
                                   }
                                   case RuntimeValueType.Range:
                                   {
                                       const set_alt = [...set.elements as RangeValue[]];
                                       new_set = set_alt.sort((a, b) =>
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
                                           message: "You can only sort Sets by Number, String, Booleans or Ranges"
                                       })
                                   }
                               }

                               return {
                                   type:     RuntimeValueType.Set,
                                   elements: new_set
                               } as SetValue;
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
                               check_args_length(args, 1, "<set>::shuffle");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::shuffle");
                               check_mutability(args[0]!, "<set>::shuffle", "Use ::shuffled for immutable sets");

                               const set = args[0] as SetValue;

                               for (let i = set.elements.length - 1; i > 0; i--)
                               {
                                   const j = Math.floor(Math.random() * (i + 1));
                                   const tmp = set.elements[i]!;
                                   set.elements[i] = set.elements[j]!;
                                   set.elements[j] = tmp;
                               }

                               return set;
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
                               check_args_length(args, 1, "<set>::shuffled");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::shuffled");

                               const set = args[0] as SetValue;
                               const elements = [...set.elements];

                               for (let i = elements.length - 1; i > 0; i--)
                               {
                                   const j = Math.floor(Math.random() * (i + 1));
                                   const tmp = elements[i]!;
                                   elements[i] = elements[j]!;
                                   elements[j] = tmp;
                               }

                               return {
                                   type:     RuntimeValueType.Set,
                                   elements: elements,
                               } as SetValue;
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
                               check_args_length(args, 2, "<set>::split");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::split");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<set>::split");
                               check_mutability(args[0]!, "<set>::split", "Use ::splitted for immutable sets");

                               const set = args[0] as SetValue;
                               let index = Math.trunc((args[1] as NumberValue).value);
                               if (index < 0) index += set.elements.length;
                               index = Math.max(0, Math.min(index, set.elements.length));

                               set.elements = [
                                   {
                                       type:     RuntimeValueType.Set,
                                       elements: set.elements.slice(0, index),
                                   } as SetValue,
                                   {
                                       type:     RuntimeValueType.Set,
                                       elements: set.elements.slice(index),
                                   } as SetValue,
                               ];

                               return set;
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
                               check_args_length(args, 2, "<set>::splitted");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::splitted");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<set>::splitted");

                               const set = args[0] as SetValue;
                               let index = Math.trunc((args[1] as NumberValue).value);
                               if (index < 0) index += set.elements.length;
                               index = Math.max(0, Math.min(index, set.elements.length));

                               return {
                                   type:     RuntimeValueType.Set,
                                   elements: [
                                       {
                                           type:     RuntimeValueType.Set,
                                           elements: set.elements.slice(0, index),
                                       } as SetValue,
                                       {
                                           type:     RuntimeValueType.Set,
                                           elements: set.elements.slice(index),
                                       } as SetValue,
                                   ],
                               } as SetValue;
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
                               check_args_length(args, 2, "<set>::group");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::group");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<set>::group");
                               check_mutability(args[0]!, "<set>::group", "Use ::grouped for immutable sets");

                               const set = (args[0] as SetValue);
                               const group_size = (args[1] as NumberValue).value;

                               if (group_size <= 0)
                               {
                                   return throw_exception({
                                       type:    "Runtime",
                                       message: "Group size must be greater than 0"
                                   });
                               }

                               const grouped_set: RuntimeValue[] = [];
                               let group_buffer: Array<RuntimeValue> = [];

                               for (const el of set.elements)
                               {
                                   if (group_buffer.length === group_size)
                                   {
                                       grouped_set.push({
                                           type:     RuntimeValueType.Set,
                                           elements: group_buffer,
                                       } as SetValue);
                                       group_buffer = [];
                                   }
                                   group_buffer.push(el);
                               }

                               if (group_buffer.length > 0)
                               {
                                   grouped_set.push({
                                       type:     RuntimeValueType.Set,
                                       elements: group_buffer,
                                   } as SetValue);
                               }

                               set.elements = grouped_set;

                               return set;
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
                               check_args_length(args, 2, "<set>::grouped");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::grouped");
                               check_arg_type(args[1]!, RuntimeValueType.Number, "<set>::grouped");

                               const set = (args[0] as SetValue);
                               const group_size = (args[1] as NumberValue).value;

                               if (group_size <= 0)
                               {
                                   return throw_exception({
                                       type:    "Runtime",
                                       message: "Group size must be greater than 0"
                                   });
                               }

                               const grouped_set: RuntimeValue[] = [];
                               let group_buffer: Array<RuntimeValue> = [];

                               for (const el of set.elements)
                               {
                                   if (group_buffer.length === group_size)
                                   {
                                       grouped_set.push({
                                           type:     RuntimeValueType.Set,
                                           elements: group_buffer,
                                       } as SetValue);
                                       group_buffer = [];
                                   }
                                   group_buffer.push(el);
                               }

                               if (group_buffer.length > 0)
                               {
                                   grouped_set.push({
                                       type:     RuntimeValueType.Set,
                                       elements: group_buffer,
                                   } as SetValue);
                               }

                               return {
                                   type:     RuntimeValueType.Set,
                                   elements: grouped_set,
                               } as SetValue;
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
                               check_args_length(args, 1, "<set>::empty");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::empty");

                               const set = args[0] as SetValue;

                               return {type: RuntimeValueType.Boolean, value: set.elements.length === 0};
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
                               check_args_length(args, 2, "<set>::map");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::map");
                               check_arg_type(args[1]!, [RuntimeValueType.Function, RuntimeValueType.NativeFunction], "<set>::map");
                               check_mutability(args[0]!, "<set>::map", "Use ::mapped for immutable sets");

                               const set = args[0] as SetValue;
                               const func = args[1] as FunctionValue | NativeFunctionValue;

                               const mapped_elements: RuntimeValue[] = [];
                               for (let i = 0; i < set.elements.length; i++)
                               {
                                   mapped_elements.push(call_fleur_function_with_index(func, set.elements[i]!, i));
                               }

                               const unique_elements: RuntimeValue[] = [];
                               for (const el of mapped_elements)
                               {
                                   const exists = unique_elements.some((existing) => is_equal(existing, el));
                                   if (!exists)
                                   {
                                       unique_elements.push(el);
                                   }
                               }

                               set.elements = unique_elements;
                               return set;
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
                               check_args_length(args, 2, "<set>::mapped");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::mapped");
                               check_arg_type(args[1]!, [RuntimeValueType.Function, RuntimeValueType.NativeFunction], "<set>::mapped");

                               const set = args[0] as SetValue;
                               const func = args[1] as FunctionValue | NativeFunctionValue;

                               const mapped_elements: RuntimeValue[] = [];
                               for (let i = 0; i < set.elements.length; i++)
                               {
                                   mapped_elements.push(call_fleur_function_with_index(func, set.elements[i]!, i));
                               }

                               const unique_elements: RuntimeValue[] = [];
                               for (const el of mapped_elements)
                               {
                                   const exists = unique_elements.some((existing) => is_equal(existing, el));
                                   if (!exists)
                                   {
                                       unique_elements.push(el);
                                   }
                               }

                               return {
                                   type:     RuntimeValueType.Set,
                                   elements: unique_elements
                               } as SetValue;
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
                               check_args_length(args, 2, "<set>::filter");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::filter");
                               check_arg_type(args[1]!, [RuntimeValueType.Function, RuntimeValueType.NativeFunction], "<set>::filter");
                               check_mutability(args[0]!, "<set>::filter", "Use ::filtered for immutable sets");

                               const set = args[0] as SetValue;
                               const predicate = args[1] as FunctionValue | NativeFunctionValue;

                               const filtered_elements: RuntimeValue[] = [];

                               for (const element of set.elements)
                               {
                                   const result = call_fleur_function(predicate, [element]);
                                   if (result.type === RuntimeValueType.Boolean && (result as BooleanValue).value)
                                   {
                                       filtered_elements.push(element);
                                   }
                               }

                               set.elements = filtered_elements;
                               return set;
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
                               check_args_length(args, 2, "<set>::filtered");
                               check_arg_type(args[0]!, RuntimeValueType.Set, "<set>::filtered");
                               check_arg_type(args[1]!, [RuntimeValueType.Function, RuntimeValueType.NativeFunction], "<set>::filtered");

                               const set = args[0] as SetValue;
                               const predicate = args[1] as FunctionValue | NativeFunctionValue;

                               const filtered_elements: RuntimeValue[] = [];

                               for (const element of set.elements)
                               {
                                   const result = call_fleur_function(predicate, [element]);
                                   if (result.type === RuntimeValueType.Boolean && (result as BooleanValue).value)
                                   {
                                       filtered_elements.push(element);
                                   }
                               }

                               return {
                                   type:     RuntimeValueType.Set,
                                   elements: filtered_elements
                               } as SetValue;
                           },
            } as NativeFunctionValue,
        ],
    ]),
};