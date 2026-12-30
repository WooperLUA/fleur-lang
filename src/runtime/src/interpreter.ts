import {
    type ArrayLiteral,
    type ArrayValue,
    type AssignmentExpression,
    type BinaryExpression,
    type BlockStatement,
    type BooleanLiteral,
    type BooleanValue,
    type CallExpression,
    type ChainedComparisonExpression,
    type ConditionalExpression,
    type ErrorValue,
    type Expression,
    type ExpressionStatement,
    type ForStatement,
    type FunctionDeclaration,
    type FunctionValue,
    type Identifier,
    type IfStatement,
    type ImportStatement,
    type IndexExpression,
    type MapLiteral,
    type MapValue,
    type MemberExpression,
    type MethodDeclaration,
    type NativeFunctionValue,
    NodeType,
    type NullValue,
    type NumberValue,
    type NumericLiteral,
    type ProcedureDeclaration,
    type ProcedureValue,
    type Program,
    type RangeExpression,
    type RangeValue,
    type ReturnStatement,
    type ReturnValue,
    type RuntimeValue,
    RuntimeValueType,
    type SetLiteral,
    type SetValue,
    type Statement,
    type StaticMemberExpression,
    type StringLiteral,
    type StringValue,
    type StructDeclaration,
    type StructField,
    type StructLiteral,
    type StructValue,
    type TryStatement,
    type UnaryExpression,
    type VariableDeclaration,
    type WhenExpression,
    type WhenStatement,
    type WhileStatement,
} from "@types";
import {
    configure_path_aliases,
    deep_copy,
    FleurError,
    get_range_iteration,
    is_equal,
    resolve_alias_path,
    stringify_value,
    throw_exception,
    validate_range_step
} from "@utils";
import {setup_stdlib} from "./stdlib";
import {setup_data_structures} from "./data-structures";
import {setup_other_structs} from "./others";
import * as node_fs from "node:fs";
import * as node_path from "node:path";
import {Parser, tokenize} from "@compiler";
import {validate_runtime_type} from "./type-checker.ts";

export class Environment
{
    private readonly parent?: Environment;
    private readonly variables: Record<string, RuntimeValue>;
    private readonly types: Record<string, string[]>;
    private constants: Set<string>;
    private methods: Map<string, Map<string, FunctionValue>>;
    public readonly aliases: Record<string, string>;
    public source?: string;
    public file?: string;

    public readonly base_dir: string;
    public readonly alias_root: string;

    constructor(parent?: Environment, base_dir?: string, aliases?: Record<string, string>, alias_root?: string)
    {
        this.parent = parent;
        // Weird quirk, but I use this instead of {} because then it would have a
        // prototype with methods, but we only want a Map like record
        this.variables = Object.create(null);
        this.types = Object.create(null);
        this.constants = new Set();
        this.methods = new Map();
        this.aliases = aliases ?? parent?.aliases ?? {};
        this.base_dir = base_dir ?? parent?.base_dir ?? process.cwd();
        this.alias_root = alias_root ?? parent?.alias_root ?? this.base_dir;
        this.source = parent?.source;
        this.file = parent?.file;
    }

    public register_method(struct_name: string, method_name: string, value: FunctionValue)
    {
        if (!this.methods.has(struct_name))
        {
            this.methods.set(struct_name, new Map());
        }
        this.methods.get(struct_name)!.set(method_name, value);
    }

    public get_methods(struct_name: string): Map<string, FunctionValue>
    {
        const all_methods = new Map<string, FunctionValue>();

        // Collect methods from parents first (less specific)
        if (this.parent)
        {
            const parent_methods = this.parent.get_methods(struct_name);
            parent_methods.forEach((v, k) => all_methods.set(k, v));
        }

        // Then add/overwrite with own methods (more specific)
        if (this.methods.has(struct_name))
        {
            this.methods.get(struct_name)!.forEach((v, k) => all_methods.set(k, v));
        }

        return all_methods;
    }

    public declare(name: string, value: RuntimeValue, is_const: boolean, type_names?: string[]): RuntimeValue
    {
        if (name in this.variables)
        {
            throw_exception({type: "Runtime", message: `Variable '${name}' is already declared.`});
        }
        this.variables[name] = value;
        if (type_names)
        {
            this.types[name] = type_names;
        }
        if (is_const) this.constants.add(name);
        return value;
    }

    public assign(name: string, value: RuntimeValue): RuntimeValue
    {
        const env = this.resolve(name);
        if (env.constants.has(name)) throw_exception({
            type:    "Runtime",
            message: `Cannot assign to constant '${name}'.`
        });
        if (name in env.types)
        {
            validate_runtime_type(value, env.types[name]!, `assignment to variable '${name}'`);
        }
        env.variables[name] = value;
        return value;
    }

    public lookup(name: string): RuntimeValue
    {
        const env = this.resolve(name);
        return env.variables[name]!;
    }

    public has(name: string): boolean
    {
        if (name in this.variables) return true;
        if (this.parent) return this.parent.has(name);
        return false;
    }

    public assign_or_declare(name: string, value: RuntimeValue): RuntimeValue
    {
        this.variables[name] = value;
        return value;
    }

    private resolve(name: string): Environment
    {
        if (name in this.variables) return this;
        if (this.parent) return this.parent.resolve(name);
        throw_exception({type: "Runtime", message: `Variable '${name}' is not defined.`});
        return this;
    }
}

export const interpret = (ast: Program, env: Environment) =>
{
    return compile_program(ast)(env);
};

const execute = (stmt: Statement, env: Environment): RuntimeValue =>
{
    try
    {
        switch (stmt.type)
        {
            case NodeType.VariableDeclaration:
                return execute_variable_declaration(stmt as VariableDeclaration, env);
            case NodeType.FunctionDeclaration:
                return execute_function_declaration(stmt as FunctionDeclaration, env);
            case NodeType.ProcedureDeclaration:
                return execute_procedure_declaration(stmt as ProcedureDeclaration, env);
            case NodeType.MethodDeclaration:
                return execute_method_declaration(stmt as MethodDeclaration, env);
            case NodeType.StructDeclaration:
                return execute_struct_declaration(stmt as StructDeclaration, env);
            case NodeType.TypeAliasDeclaration:
                return {type: RuntimeValueType.Null, value: null};
            case NodeType.IfStatement:
                return execute_if_statement(stmt as IfStatement, env);
            case NodeType.WhenStatement:
                return execute_when_statement(stmt as WhenStatement, env);
            case NodeType.ForStatement:
                return execute_for_statement(stmt as ForStatement, env);
            case NodeType.WhileStatement:
                return execute_while_statement(stmt as WhileStatement, env);
            case NodeType.ReturnStatement:
                return {
                    type:  RuntimeValueType.Return,
                    value: evaluate((stmt as ReturnStatement).value, env)
                } as ReturnValue;
            case NodeType.TryStatement:
                return execute_try_statement(stmt as TryStatement, env);
            case NodeType.ImportStatement:
                return execute_import_statement(stmt as ImportStatement, env);
            case NodeType.BreakStatement:
                return {type: RuntimeValueType.Break};
            case NodeType.ContinueStatement:
                return {type: RuntimeValueType.Continue};
            case NodeType.BlockStatement:
                return execute_block_statement(stmt as BlockStatement, new Environment(env));
            case NodeType.ExpressionStatement:
                return evaluate((stmt as ExpressionStatement).expression, env);
            default:
                throw_exception({
                    type:    "Runtime",
                    message: `Unknown statement type: ${(stmt as any).type}`
                });
                return {type: RuntimeValueType.Null, value: null};
        }
    }
    catch (e)
    {
        if (e instanceof FleurError)
        {
            const errVal = e.value as ErrorValue;
            // Inject location from the AST node if it doesn't have one
            if (!errVal.line && stmt.line) errVal.line = Number(stmt.line);
            if (!errVal.column && stmt.column) errVal.column = Number(stmt.column);
            // Inject source code and file path from the Environment
            if (!errVal.source && env.source) errVal.source = env.source;
            if (!errVal.file && env.file) errVal.file = env.file;
        }
        throw e;
    }
};

const execute_block_statement = (block: BlockStatement, env: Environment): RuntimeValue =>
{
    let last_result: RuntimeValue = {type: RuntimeValueType.Null, value: null};
    for (const stmt of block.body)
    {
        const result = execute(stmt, env);
        if (result.type === RuntimeValueType.Return ||
            result.type === RuntimeValueType.Break ||
            result.type === RuntimeValueType.Continue)
        {
            return result;
        }
        last_result = result;
    }
    return last_result;
};

const is_truthy = (val: RuntimeValue): boolean =>
{
    if (val.type === RuntimeValueType.Boolean) return (val as BooleanValue).value;
    if (val.type === RuntimeValueType.Null) return false;
    if (val.type === RuntimeValueType.Number) return (val as NumberValue).value !== 0;
    return true;
};

const matches_when_case = (subject: RuntimeValue, case_value: Expression, env: Environment): boolean =>
{
    const value = evaluate(case_value, env);

    // A boolean case expression is a guard clause, unless the subject is itself a
    // boolean (in which case it is matched like any other literal).
    if (value.type === RuntimeValueType.Boolean && subject.type !== RuntimeValueType.Boolean)
    {
        return is_truthy(value);
    }

    return is_equal(subject, value);
};

const set_immutable_recursive = (val: RuntimeValue): void =>
{
    if (!val) return;
    (val as any).is_immutable = true;
    switch (val.type)
    {
        case RuntimeValueType.Array:
        case RuntimeValueType.Set:
            for (const el of (val as any).elements)
            {
                set_immutable_recursive(el);
            }
            break;
        case RuntimeValueType.Map:
            for (const el of (val as any).elements)
            {
                set_immutable_recursive(el.key);
                set_immutable_recursive(el.value);
            }
            break;
        case RuntimeValueType.Struct:
            for (const [, v] of (val as any).properties)
            {
                set_immutable_recursive(v);
            }
            break;
    }
};

const execute_variable_declaration = (stmt: VariableDeclaration, env: Environment): RuntimeValue =>
{
    const value = evaluate(stmt.value, env);

    if (stmt.type_annotation)
    {
        validate_runtime_type(value, stmt.type_annotation.names, `variable '${stmt.identifier}'`);
    }

    if (stmt.is_const)
    {
        set_immutable_recursive(value);
    }
    return env.declare(stmt.identifier, value, stmt.is_const, stmt.type_annotation?.names);
};

const execute_function_declaration = (stmt: FunctionDeclaration, env: Environment): RuntimeValue =>
{
    const func: FunctionValue = {
        type:       RuntimeValueType.Function,
        identifier: stmt.identifier,
        parameters: stmt.parameters,
        body:       stmt.body,
        env
    };
    return env.declare(stmt.identifier, func, true);
};

const execute_procedure_declaration = (stmt: ProcedureDeclaration, env: Environment): RuntimeValue =>
{
    const proc: ProcedureValue = {
        type:       RuntimeValueType.Procedure,
        identifier: stmt.identifier,
        parameters: stmt.parameters,
        body:       stmt.body,
        env
    };
    return env.declare(stmt.identifier, proc, true);
};

const execute_method_declaration = (stmt: MethodDeclaration, env: Environment): RuntimeValue =>
{
    const method: FunctionValue = {
        type:       RuntimeValueType.Function,
        identifier: stmt.identifier,
        parameters: stmt.parameters,
        body:       stmt.body,
        env,
        is_method:  true
    };

    const struct_decl = env.lookup(stmt.struct_name) as StructValue;
    if (struct_decl && struct_decl.type === RuntimeValueType.Struct && struct_decl.is_declaration)
    {
        struct_decl.methods.set(stmt.identifier, method);
    }

    return {type: RuntimeValueType.Null, value: null};
};

const structs = new Map<string, StructField[]>();
const execute_struct_declaration = (stmt: StructDeclaration, env: Environment): RuntimeValue =>
{
    structs.set(stmt.identifier, stmt.fields);

    const struct_val: StructValue = {
        type:           RuntimeValueType.Struct,
        identifier:     stmt.identifier,
        properties:     new Map<string, RuntimeValue>(),
        methods:        new Map<string, FunctionValue>(),
        fields:         stmt.fields,
        is_declaration: true
    };

    env.declare(stmt.identifier, struct_val, true);

    return {type: RuntimeValueType.Null, value: null};
};

const execute_if_statement = (stmt: IfStatement, env: Environment): RuntimeValue =>
{
    const condition = evaluate(stmt.condition, env);
    if (is_truthy(condition))
    {
        return execute(stmt.consequent, env);
    }
    else if (stmt.alternate)
    {
        return execute(stmt.alternate, env);
    }

    return {type: RuntimeValueType.Null, value: null};
};

const execute_when_statement = (stmt: WhenStatement, env: Environment): RuntimeValue =>
{
    const val = evaluate(stmt.expression, env);

    // Declarations between the subject and the first case are scoped to the
    // whole when and are visible to case values, guards and bodies.
    const when_env = new Environment(env);
    for (const declaration of stmt.declarations ?? [])
    {
        execute(declaration, when_env);
    }

    for (const case_ of stmt.cases)
    {
        if (case_.value === "else")
        {
            return execute(case_.body, when_env);
        }

        if (matches_when_case(val, case_.value, when_env))
        {
            return execute(case_.body, when_env);
        }
    }

    return {type: RuntimeValueType.Null, value: null};
};

const execute_for_statement = (stmt: ForStatement, env: Environment): RuntimeValue =>
{
    let last_result: RuntimeValue = {type: RuntimeValueType.Null, value: null};
    const loop_env = new Environment(env);

    // Ranges
    const iterable = evaluate(stmt.iterable, env);

    if (iterable.type === RuntimeValueType.Range)
    {
        const {start, end, step, epsilon} = get_range_iteration(iterable as RangeValue);

        for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
        {
            loop_env.assign_or_declare(stmt.identifier, {type: RuntimeValueType.Number, value: i});
            const result = execute(stmt.body, loop_env);
            if (result.type === RuntimeValueType.Return) return result;
            if (result.type === RuntimeValueType.Break) break;
            if (result.type === RuntimeValueType.Continue) continue;
            last_result = result;
        }
    }
    else if (iterable.type === RuntimeValueType.Array)
    {
        const elements = (iterable as ArrayValue).elements;
        for (const el of elements)
        {
            loop_env.assign_or_declare(stmt.identifier, el);
            if (stmt.index_identifier)
                loop_env.assign_or_declare(stmt.index_identifier, {type: RuntimeValueType.Number, value: elements.indexOf(el)});
            const result = execute(stmt.body, loop_env);
            if (result.type === RuntimeValueType.Return) return result;
            if (result.type === RuntimeValueType.Break) break;
            if (result.type === RuntimeValueType.Continue) continue;
            last_result = result;
        }
    }
    else if (iterable.type === RuntimeValueType.Set)
    {
        const elements = (iterable as SetValue).elements;
        for (const el of elements)
        {
            loop_env.assign_or_declare(stmt.identifier, el);
            if (stmt.index_identifier)
                loop_env.assign_or_declare(stmt.index_identifier, {type: RuntimeValueType.Number, value: elements.indexOf(el)});
            const result = execute(stmt.body, loop_env);
            if (result.type === RuntimeValueType.Return) return result;
            if (result.type === RuntimeValueType.Break) break;
            if (result.type === RuntimeValueType.Continue) continue;
            last_result = result;
        }
    }
    else if (iterable.type === RuntimeValueType.String)
    {
        const characters = (iterable as StringValue).value;
        for (let i = 0; i < characters.length; i++)
        {
            loop_env.assign_or_declare(stmt.identifier, {type: RuntimeValueType.String, value: characters[i]!});
            if (stmt.index_identifier)
                loop_env.assign_or_declare(stmt.index_identifier, {type: RuntimeValueType.Number, value: i});
            const result = execute(stmt.body, loop_env);
            if (result.type === RuntimeValueType.Return) return result;
            if (result.type === RuntimeValueType.Break) break;
            if (result.type === RuntimeValueType.Continue) continue;
            last_result = result;
        }
    }
    else if (iterable.type === RuntimeValueType.Struct)
    {
        const struct = iterable as StructValue;
        // yields an array of [key, value]
        for (const [key, value] of struct.properties.entries())
        {
            const pair: ArrayValue = {
                type:     RuntimeValueType.Array,
                elements: [
                    {type: RuntimeValueType.String, value: key},
                    value
                ]
            };
            loop_env.assign_or_declare(stmt.identifier, pair);
            const result = execute(stmt.body, loop_env);
            if (result.type === RuntimeValueType.Return) return result;
            if (result.type === RuntimeValueType.Break) break;
            if (result.type === RuntimeValueType.Continue) continue;
            last_result = result;
        }
    }
    else if (iterable.type === RuntimeValueType.Map)
    {
        const map = iterable as MapValue;
        for (const el of map.elements)
        {
            const pair: ArrayValue = {
                type:     RuntimeValueType.Array,
                elements: [el.key, el.value]
            };
            loop_env.assign_or_declare(stmt.identifier, pair);
            const result = execute(stmt.body, loop_env);
            if (result.type === RuntimeValueType.Return) return result;
            if (result.type === RuntimeValueType.Break) break;
            if (result.type === RuntimeValueType.Continue) continue;
            last_result = result;
        }
    }
    else
    {
        throw_exception({
            type:    "Runtime",
            message: `Cannot iterate over type '${iterable.type}'. Expected Array, Set, Map, Struct, String, or Range.`
        });
    }

    return last_result;
}

const execute_try_statement = (stmt: TryStatement, env: Environment): RuntimeValue =>
{
    try
    {
        return execute(stmt.body, env);
    }
    catch (e)
    {
        if (e instanceof FleurError)
        {
            const catch_env = new Environment(env);
            catch_env.declare(stmt.catch_param, e.value, false);
            return execute(stmt.catch_body, catch_env);
        }
        throw e;
    }
};

const moduleCache = new Map<string, Record<string, RuntimeValue>>();
const moduleTypeAliases = new Map<string, Set<string>>();
const loadedModulePaths = new Set<string>();

export const reset_module_cache = (): void =>
{
    moduleCache.clear();
    moduleTypeAliases.clear();
    loadedModulePaths.clear();
};

export const get_loaded_module_paths = (): string[] => [...loadedModulePaths];

const execute_import_statement = (stmt: ImportStatement, env: Environment): RuntimeValue =>
{
    const target_path = resolve_alias_path(stmt.source, {
        base_dir:   env.base_dir,
        aliases:    env.aliases,
        alias_root: env.alias_root
    });
    const target_dir = node_path.dirname(target_path);
    loadedModulePaths.add(target_path);

    if (moduleCache.has(target_path))
    {
        const cached_exports = moduleCache.get(target_path)!;
        bind_exports(cached_exports, moduleTypeAliases.get(target_path) ?? new Set(), stmt.specifiers, env, stmt.source);
        return {type: RuntimeValueType.Null, value: null};
    }

    moduleCache.set(target_path, {});

    if (!node_fs.existsSync(target_path))
    {
        throw_exception({
            type:    "Runtime",
            message: `Module not found: ${stmt.source} (resolved to ${target_path})`
        });
    }

    const code = node_fs.readFileSync(target_path, "utf-8");

    let ast: Program;
    try
    {
        const tokens = tokenize(code);
        ast = new Parser(tokens, {
            base_dir:   target_dir,
            aliases:    env.aliases,
            alias_root: env.alias_root,
            file_path:  target_path
        }).parse();
    }
    catch (e)
    {
        if (e instanceof FleurError)
        {
            const error = e.value as ErrorValue;
            if (error.line !== undefined && error.column !== undefined)
            {
                error.source ??= code;
                error.file ??= target_path;
            }
        }
        throw e;
    }

    const module_env = new Environment(env, target_dir);
    module_env.source = code;
    module_env.file = target_path;

    interpret(ast, module_env);

    const exports: Record<string, RuntimeValue> = {};
    const type_aliases = new Set<string>();
    for (const s of ast.body)
    {
        if (s.type === NodeType.TypeAliasDeclaration)
        {
            if (s.is_pub) type_aliases.add(s.identifier);
            continue;
        }
        if ((s as any).is_pub && 'identifier' in s)
        {
            const name = (s as any).identifier;
            exports[name] = module_env.lookup(name);
        }
    }

    moduleTypeAliases.set(target_path, type_aliases);
    moduleCache.set(target_path, exports);
    bind_exports(exports, type_aliases, stmt.specifiers, env, stmt.source);

    return {type: RuntimeValueType.Null, value: null};
};

const bind_exports = (exports: Record<string, RuntimeValue>, type_aliases: Set<string>, specifiers: string[], env: Environment, source: string) =>
{
    for (const name of specifiers)
    {
        if (name in exports)
        {
            env.declare(name, exports[name]!, true);
            continue;
        }
        if (type_aliases.has(name))
        {
            // Type aliases are expanded by the parser and have no runtime value.
            continue;
        }
        throw_exception({type: "Runtime", message: `Module '${source}' does not export '${name}'.`});
    }
};

export const create_global_env = (
    args: string[] = [],
    base_dir: string = process.cwd(),
    aliases: Record<string, string> = {},
    alias_root: string = base_dir
): Environment =>
{
    reset_module_cache();
    configure_path_aliases(aliases, alias_root);
    const env = new Environment(undefined, base_dir, aliases, alias_root);
    setup_stdlib(env, args);
    setup_data_structures(env, args);
    setup_other_structs(env, args);
    return env;
};

const execute_while_statement = (stmt: WhileStatement, env: Environment): RuntimeValue =>
{
    let last_result: RuntimeValue = {type: RuntimeValueType.Null, value: null};
    while (true)
    {
        const condition = evaluate(stmt.condition, env);
        if (!is_truthy(condition)) break;

        const result = execute(stmt.body, env);
        if (result.type === RuntimeValueType.Return) return result;
        if (result.type === RuntimeValueType.Break) break;
        if (result.type === RuntimeValueType.Continue) continue;
        last_result = result;
    }
    return last_result;
};

const evaluate_expr = (expr: Expression, env: Environment) =>
{
    switch (expr.type)
    {
        case NodeType.NumericLiteral:
            return {type: RuntimeValueType.Number, value: (expr as NumericLiteral).value};
        case NodeType.StringLiteral:
            return {type: RuntimeValueType.String, value: (expr as StringLiteral).value};
        case NodeType.BooleanLiteral:
            return {type: RuntimeValueType.Boolean, value: (expr as BooleanLiteral).value};
        case NodeType.NullLiteral:
            return {type: RuntimeValueType.Null, value: null};
        case NodeType.Identifier:
            return env.lookup((expr as Identifier).name);
        case NodeType.BinaryExpression:
            return evaluate_binary_expression(expr as BinaryExpression, env);
        case NodeType.ChainedComparisonExpression:
            return evaluate_chained_comparison(expr as ChainedComparisonExpression, env);
        case NodeType.UnaryExpression:
            return evaluate_unary_expression(expr as UnaryExpression, env);
        case NodeType.ArrayLiteral:
            return {
                type:     RuntimeValueType.Array,
                elements: (expr as ArrayLiteral).elements.map(e => evaluate(e, env))
            };
        case NodeType.SetLiteral:
        {
            const elements = (expr as SetLiteral).elements.map(e => evaluate(e, env));
            return {
                type:     RuntimeValueType.Set,
                elements: elements.filter((element, index, all) =>
                    all.findIndex(other => is_equal(other, element)) === index
                )
            } as SetValue;
        }
        case NodeType.MapLiteral:
            const map_expr = expr as MapLiteral;
            const map_elements: { key: RuntimeValue; value: RuntimeValue }[] = [];
            for (const entry of map_expr.entries)
            {
                const key = evaluate(entry.key, env);
                const value = evaluate(entry.value, env);
                map_elements.push({key, value});
            }
            return {
                type:     RuntimeValueType.Map,
                elements: map_elements
            } as MapValue;
        case NodeType.StructLiteral:
            return evaluate_struct_literal(expr as StructLiteral, env);
        case NodeType.CallExpression:
            return evaluate_call_expression(expr as CallExpression, env);
        case NodeType.MemberExpression:
            return evaluate_member_expression(expr as MemberExpression, env);
        case NodeType.StaticMemberExpression:
            return evaluate_static_member_expression(expr as StaticMemberExpression, env);
        case NodeType.IndexExpression:
            return evaluate_index_expression(expr as IndexExpression, env);
        case NodeType.AssignmentExpression:
            return evaluate_assignment_expression(expr as AssignmentExpression, env);
        case NodeType.ConditionalExpression:
            const conditional_expr = expr as ConditionalExpression;
            return is_truthy(evaluate(conditional_expr.condition, env))
                ? evaluate(conditional_expr.consequent, env)
                : evaluate(conditional_expr.alternate, env);
        case NodeType.WhenExpression:
            return evaluate_when_expression(expr as WhenExpression, env);
        case NodeType.RangeExpression:
        {
            const range_expr = expr as RangeExpression;
            const range: RangeValue = {
                type:  RuntimeValueType.Range,
                start: evaluate(range_expr.start, env),
                end:   evaluate(range_expr.end, env)
            };

            if (range_expr.step)
            {
                const step = evaluate(range_expr.step, env);

                if (step.type !== RuntimeValueType.Number)
                {
                    throw_exception({type: "Runtime", message: "Range step must be a number."});
                }

                validate_range_step(step as NumberValue, "Range");
                range.step = {type: RuntimeValueType.Number, value: Math.abs((step as NumberValue).value)};
            }

            return range;
        }
        default:
            throw_exception({
                type:    "Runtime",
                message: `Unknown expression type: ${(expr as any).type}`
            });
            return {type: RuntimeValueType.Null, value: null};
    }
}

export const evaluate = (expr: Expression, env: Environment): RuntimeValue =>
{
    try
    {
        const res = evaluate_expr(expr, env);

        // those "middlewares" basically replace all the shitty JavaScript quirky null variants to just null

        // undefined -> null
        if (res === undefined)
        {
            return {type: RuntimeValueType.Null, value: null};
        }

        // NaN -> null
        if (res.type === RuntimeValueType.Number && Number.isNaN((res as NumberValue).value))
        {
            return {type: RuntimeValueType.Null, value: null};
        }
        if (res.type === RuntimeValueType.Number && Number.isNaN((res as NumberValue).value))
        {
            return {type: RuntimeValueType.Null, value: null};
        }
        //@ts-ignore
        return res;
    }
    catch (e)
    {
        if (e instanceof FleurError)
        {
            const errVal = e.value as ErrorValue;
            if (!errVal.line && expr.line) errVal.line = Number(expr.line);
            if (!errVal.column && expr.column) errVal.column = Number(expr.column);
            if (!errVal.source && env.source) errVal.source = env.source;
            if (!errVal.file && env.file) errVal.file = env.file;
        }
        throw e;
    }
};

const evaluate_when_expression = (expr: WhenExpression, env: Environment): RuntimeValue =>
{
    const val = evaluate(expr.expression, env);

    // Declarations between the subject and the first case are scoped to the
    // whole when and are visible to case values, guards and bodies.
    const when_env = new Environment(env);
    for (const declaration of expr.declarations ?? [])
    {
        execute(declaration, when_env);
    }

    for (const case_ of expr.cases)
    {
        if (case_.value === "else")
        {
            return evaluate(case_.body, when_env);
        }

        if (matches_when_case(val, case_.value, when_env))
        {
            return evaluate(case_.body, when_env);
        }
    }

    return {type: RuntimeValueType.Null, value: null};
};

const concatenate_collections = (left: RuntimeValue, right: RuntimeValue): RuntimeValue | null =>
{
    if (left.type === RuntimeValueType.Array && right.type === RuntimeValueType.Array)
    {
        return {
            type:     RuntimeValueType.Array,
            elements: [...(left as ArrayValue).elements, ...(right as ArrayValue).elements]
        } as ArrayValue;
    }

    if (left.type === RuntimeValueType.Set && right.type === RuntimeValueType.Set)
    {
        const combined = [...(left as SetValue).elements, ...(right as SetValue).elements];
        const unique = combined.filter((element, index, elements) =>
            elements.findIndex(other => is_equal(other, element)) === index
        );

        return {
            type:     RuntimeValueType.Set,
            elements: unique
        } as SetValue;
    }

    return null;
};

const evaluate_binary_expression = (expr: BinaryExpression, env: Environment): RuntimeValue =>
{
    if (expr.operator === "and")
    {
        const left = evaluate(expr.left, env);
        if (!is_truthy(left)) return left;
        return evaluate(expr.right, env);
    }

    if (expr.operator === "or")
    {
        const left = evaluate(expr.left, env);
        if (is_truthy(left)) return left;
        return evaluate(expr.right, env);
    }

    if (expr.operator === "??")
    {
        const left = evaluate(expr.left, env);
        if (left.type !== RuntimeValueType.Null)
        {
            return left;
        }
        return evaluate(expr.right, env);
    }

    const left = evaluate(expr.left, env);
    const right = evaluate(expr.right, env);

    if (left.type === RuntimeValueType.String && expr.operator === "+")
    {
        return {
            type:  RuntimeValueType.String,
            value: (left as StringValue).value + stringify_value(right)
        } as StringValue;
    }

    switch (expr.operator)
    {
        case "+":
        {
            const concatenated = concatenate_collections(left, right);
            if (concatenated) return concatenated;

            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                return {
                    type:  RuntimeValueType.Number,
                    value: (left as NumberValue).value + (right as NumberValue).value
                } as NumberValue;
            }
            throw_exception({
                type:    "Runtime",
                message: `Operator '+' cannot be applied to types ${left.type} and ${right.type}.`
            });
            return {type: RuntimeValueType.Null, value: null};
        }

        case "-":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                return {
                    type:  RuntimeValueType.Number,
                    value: (left as NumberValue).value - (right as NumberValue).value
                } as NumberValue;
            }
            throw_exception({
                type:    "Runtime",
                message: `Operator '-' cannot be applied to types ${left.type} and ${right.type}.`
            });
            return {type: RuntimeValueType.Null, value: null};

        case "*":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                return {
                    type:  RuntimeValueType.Number,
                    value: (left as NumberValue).value * (right as NumberValue).value
                } as NumberValue;
            }
            throw_exception({type: "Runtime", message: `Operator '*' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        case "^":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                return {
                    type:  RuntimeValueType.Number,
                    value: Math.pow((left as NumberValue).value, (right as NumberValue).value)
                } as NumberValue;
            }
            throw_exception({type: "Runtime", message: `Operator '^' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        case "/":
        {
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                const left_val = (left as NumberValue).value;
                const right_val = (right as NumberValue).value;
                if (right_val === 0) return throw_exception({
                    type:    "Runtime",
                    message: "Impossible to divide by 0"
                });
                return {type: RuntimeValueType.Number, value: left_val / right_val} as NumberValue;
            }
            throw_exception({type: "Runtime", message: `Operator '/' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};
        }

        case "%":
        {
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                const left_val = (left as NumberValue).value;
                const right_val = (right as NumberValue).value;
                if (right_val === 0) return throw_exception({
                    type:    "Runtime",
                    message: "Impossible to % by 0"
                });
                return {type: RuntimeValueType.Number, value: left_val % right_val} as NumberValue;
            }
            throw_exception({type: "Runtime", message: `Operator '%' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};
        }

        case "==":
            return {type: RuntimeValueType.Boolean, value: is_equal(left, right)} as BooleanValue;
        case "!=":
            return {type: RuntimeValueType.Boolean, value: !is_equal(left, right)} as BooleanValue;
        case "is":
            return {type: RuntimeValueType.Boolean, value: left === right} as BooleanValue;

        case "<":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                return {
                    type:  RuntimeValueType.Boolean,
                    value: (left as NumberValue).value < (right as NumberValue).value
                } as BooleanValue;
            throw_exception({type: "Runtime", message: `Operator '<' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        case "<=":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                return {
                    type:  RuntimeValueType.Boolean,
                    value: (left as NumberValue).value <= (right as NumberValue).value
                } as BooleanValue;
            throw_exception({type: "Runtime", message: `Operator '<=' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        case ">":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                return {
                    type:  RuntimeValueType.Boolean,
                    value: (left as NumberValue).value > (right as NumberValue).value
                } as BooleanValue;
            throw_exception({type: "Runtime", message: `Operator '>' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        case ">=":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                return {
                    type:  RuntimeValueType.Boolean,
                    value: (left as NumberValue).value >= (right as NumberValue).value
                } as BooleanValue;
            throw_exception({type: "Runtime", message: `Operator '>=' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        case "xor":
            return {type: RuntimeValueType.Boolean, value: is_truthy(left) !== is_truthy(right)} as BooleanValue;

        case "band":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                return {
                    type:  RuntimeValueType.Number,
                    value: (left as NumberValue).value & (right as NumberValue).value
                } as NumberValue;
            }
            throw_exception({type: "Runtime", message: `Operator 'band' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        case "bor":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                return {
                    type:  RuntimeValueType.Number,
                    value: (left as NumberValue).value | (right as NumberValue).value
                } as NumberValue;
            }
            throw_exception({type: "Runtime", message: `Operator 'bor' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        case "bxor":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                return {
                    type:  RuntimeValueType.Number,
                    value: (left as NumberValue).value ^ (right as NumberValue).value
                } as NumberValue;
            }
            throw_exception({type: "Runtime", message: `Operator 'bxor' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        case "bshl":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                return {
                    type:  RuntimeValueType.Number,
                    value: (left as NumberValue).value << (right as NumberValue).value
                } as NumberValue;
            }
            throw_exception({type: "Runtime", message: `Operator 'bshl' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        case "bshr":
            if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
            {
                return {
                    type:  RuntimeValueType.Number,
                    value: (left as NumberValue).value >> (right as NumberValue).value
                } as NumberValue;
            }
            throw_exception({type: "Runtime", message: `Operator 'bshr' can only be applied to numbers.`});
            return {type: RuntimeValueType.Null, value: null};

        default:
            throw_exception({
                type:    "Runtime",
                message: `Unknown operator: ${expr.operator}`
            });
            return {type: RuntimeValueType.Null, value: null};
    }
};

const evaluate_chained_comparison = (expr: ChainedComparisonExpression, env: Environment): RuntimeValue =>
{
    let left = evaluate(expr.operands[0]!, env);

    for (let i = 0; i < expr.operators.length; i++)
    {
        const right = evaluate(expr.operands[i + 1]!, env);
        const operator = expr.operators[i]!;

        if (left.type !== RuntimeValueType.Number || right.type !== RuntimeValueType.Number)
        {
            throw_exception({
                type:    "Runtime",
                message: `Operator '${operator}' can only be applied to numbers.`
            });
        }

        const l_val = (left as NumberValue).value;
        const r_val = (right as NumberValue).value;

        let matches: boolean;
        switch (operator)
        {
            case "<":
                matches = l_val < r_val;
                break;
            case "<=":
                matches = l_val <= r_val;
                break;
            case ">":
                matches = l_val > r_val;
                break;
            case ">=":
                matches = l_val >= r_val;
                break;
            default:
                throw_exception({
                    type:    "Runtime",
                    message: `Unknown operator: ${operator}`
                });
                return {type: RuntimeValueType.Null, value: null};
        }

        if (!matches)
        {
            return {type: RuntimeValueType.Boolean, value: false} as BooleanValue;
        }

        left = right;
    }

    return {type: RuntimeValueType.Boolean, value: true} as BooleanValue;
};

const evaluate_unary_expression = (expr: UnaryExpression, env: Environment): RuntimeValue =>
{
    const arg = evaluate(expr.argument, env);
    switch (expr.operator)
    {
        case "not":
            return {type: RuntimeValueType.Boolean, value: !is_truthy(arg)};
        case "-":
            return {type: RuntimeValueType.Number, value: -(arg as NumberValue).value};
        default:
            throw_exception({
                type:    "Runtime",
                message: `Unknown unary operator: ${expr.operator}`
            });
            return {type: RuntimeValueType.Null, value: null};
    }
};

const evaluate_struct_literal = (expr: StructLiteral, env: Environment): RuntimeValue =>
{
    const expected_fields = structs.get(expr.identifier);
    if (!expected_fields)
    {
        throw_exception({
            type:    "Runtime",
            message: `Struct '${expr.identifier}' is not defined.`
        });
    }

    const provided_fields = new Set(expr.properties.map(p => p.name));

    const missing_fields: string[] = [];
    for (const field of expected_fields!)
    {
        if (!provided_fields.has(field.name))
        {
            missing_fields.push(field.name);
        }
    }
    if (missing_fields.length > 0)
    {
        return throw_exception({
            type:    "Runtime",
            message: `Missing required ${missing_fields.length > 1 ? 'properties' : 'property'} '${missing_fields.join(', ')}' when instantiating struct '${expr.identifier}'.`
        });
    }

    const unknown_fields: string[] = [];
    for (const prop of expr.properties)
    {
        const field_def = expected_fields!.find(f => f.name === prop.name);
        if (!field_def)
        {
            unknown_fields.push(prop.name);
        }
    }
    if (unknown_fields.length > 0)
    {
        return throw_exception({
            type:    "Runtime",
            message: `Unknown ${unknown_fields.length > 1 ? 'properties' : 'property'} '${unknown_fields.join(', ')}' when instantiating struct '${expr.identifier}'.`
        });
    }

    const properties = new Map<string, RuntimeValue>();
    for (const prop of expr.properties)
    {
        const evaluated_val = evaluate(prop.value, env);
        const field_def = expected_fields!.find(f => f.name === prop.name);
        if (field_def?.type_annotation)
        {
            validate_runtime_type(evaluated_val, field_def.type_annotation.names, `struct '${expr.identifier}' property '${prop.name}'`);
        }
        properties.set(prop.name, evaluated_val);
    }

    return {
        type:           RuntimeValueType.Struct,
        identifier:     expr.identifier,
        properties,
        methods:        (env.lookup(expr.identifier) as StructValue).methods, // <-- CHANGE: Inherit from declaration
        is_declaration: false
    } as StructValue;
};

export const call_callable = (
    func: RuntimeValue,
    args: RuntimeValue[],
    this_val: RuntimeValue | null = null
): RuntimeValue =>
{
    if (func.type === RuntimeValueType.NativeFunction)
    {
        const nativeFunc = func as NativeFunctionValue;
        let finalArgs = args;

        // This automatically passes the (array | set | struct) instance as the first argument to the method
        if (nativeFunc.is_method && this_val)
        {
            finalArgs = [this_val, ...args];
        }

        return nativeFunc.call(finalArgs);
    }

    if (func.type === RuntimeValueType.Function || func.type === RuntimeValueType.Procedure)
    {
        const fn = func as (FunctionValue | ProcedureValue);
        if (args.length > fn.parameters.length)
        {
            throw_exception({
                type:    "Runtime",
                message: `Function '${fn.identifier}' expected at most ${fn.parameters.length} arguments, got ${args.length}.`
            });
        }

        const call_env = new Environment(fn.env);
        if (this_val)
        {
            call_env.declare("this", this_val, true);
        }

        for (let i = 0; i < fn.parameters.length; i++)
        {
            const param = fn.parameters[i]!;
            let arg_val = args[i];

            // argument was not provided by the caller
            if (arg_val === undefined)
            {
                if (param.default_value)
                {
                    // Evaluate defaults in the call environment so they can
                    // reference parameters declared before this one.
                    arg_val = evaluate(param.default_value, call_env);
                }
                else
                {
                    throw_exception({
                        type:    "Runtime",
                        message: `Missing required argument '${param.name}' in call to '${fn.identifier}'.`
                    });
                }
            }

            if (param.type_annotation)
            {
                validate_runtime_type(arg_val!, param.type_annotation.names, `argument '${param.name}'`);
            }

            call_env.declare(param.name, arg_val!, false, param.type_annotation?.names);
        }

        const result = execute_compiled_statement(fn.body, call_env);
        if (result.type === RuntimeValueType.Break || result.type === RuntimeValueType.Continue)
        {
            throw_exception({
                type:    "Runtime",
                message: "break and continue cannot be used inside functions or procedures."
            });
        }

        if (result.type === RuntimeValueType.Return)
        {
            const return_val = (result as ReturnValue).value;

            if (fn.type === RuntimeValueType.Function && (fn as any).return_type)
            {
                validate_runtime_type(return_val, (fn as any).return_type.names, `return value of '${fn.identifier}'`);
            }

            return return_val;
        }

        if (fn.type === RuntimeValueType.Procedure || (fn as FunctionValue).is_method)
        {
            return {type: RuntimeValueType.Null, value: null};
        }

        // fallback.
        return result;
    }

    throw_exception({
        type:    "Runtime",
        message: "Callee is not a function or procedure."
    });
    return {type: RuntimeValueType.Null, value: null};
};

const evaluate_call_expression = (expr: CallExpression, env: Environment): RuntimeValue =>
{
    let func: RuntimeValue = {type: RuntimeValueType.Null, value: null};
    let args: RuntimeValue[];
    let this_val: RuntimeValue | null = null;

    if (expr.callee.type === NodeType.StaticMemberExpression)
    {
        const member = expr.callee as StaticMemberExpression;
        const object = evaluate(member.object, env);

        const valid_members = [RuntimeValueType.Array, RuntimeValueType.Set, RuntimeValueType.Error, RuntimeValueType.Range, RuntimeValueType.Map];

        if (valid_members.includes(object.type))
        {
            const ns_name = object.type.toString();
            const ns = env.lookup(ns_name) as StructValue;

            if (ns.methods.has(member.property.name))
            {
                func = ns.methods.get(member.property.name)!;
                this_val = object;
            }
            else
            {
                throw_exception({
                    type:    "Runtime",
                    message: `Method '${member.property.name}' does not exist on ${ns_name}.`
                });
                return {type: RuntimeValueType.Null, value: null};
            }
        }
        else if (object.type === RuntimeValueType.Struct)
        {
            const struct = object as StructValue;
            if (struct.is_declaration)
            {
                if (member.property.name === "new")
                {
                    if (struct.methods.has("new"))
                    {
                        func = struct.methods.get("new")!;
                        this_val = struct;
                    }
                    else
                    {
                        throw_exception({
                            type:    "Runtime",
                            message: `Struct '${struct.identifier}' does not have a '::new' method.`
                        });
                        return {type: RuntimeValueType.Null, value: null};
                    }
                }
                else
                {
                    throw_exception({
                        type:    "Runtime",
                        message: `Method '${member.property.name}' cannot be called on the struct '${struct.identifier}' itself. Only '::new' is allowed as a static method.`
                    });
                    return {type: RuntimeValueType.Null, value: null};
                }
            }
            else
            {
                if (struct.methods.has(member.property.name))
                {
                    func = struct.methods.get(member.property.name)!;
                    this_val = struct;
                }
                else
                {
                    let found = false;
                    if (env.has("Struct"))
                    {
                        const baseStruct = env.lookup("Struct") as StructValue;
                        if (baseStruct.methods.has(member.property.name))
                        {
                            func = baseStruct.methods.get(member.property.name)!;
                            this_val = struct;
                            found = true;
                        }
                    }
                    if (!found)
                    {
                        throw_exception({
                            type:    "Runtime",
                            message: `Method '${member.property.name}' does not exist on '${struct.identifier}'.`
                        });
                        return {type: RuntimeValueType.Null, value: null};
                    }
                }
            }
        }
        else
        {
            func = evaluate_static_member_expression(member, env);
        }
    }
    else if (expr.callee.type === NodeType.MemberExpression)
    {
        const member = expr.callee as MemberExpression;
        const object = evaluate(member.object, env);
        if (object.type === RuntimeValueType.Struct)
        {
            const struct = object as StructValue;
            if (struct.properties.has(member.property.name))
            {
                func = struct.properties.get(member.property.name)!;
            }
            else
            {
                throw_exception({
                    type:    "Runtime",
                    message: `Property '${member.property.name}' does not exist on struct '${struct.identifier}'. Use '::' for methods.`
                });
                return {type: RuntimeValueType.Null, value: null};
            }
        }
        else
        {
            func = evaluate_member_expression(member, env);
        }
    }
    else
    {
        func = evaluate(expr.callee, env);
    }

    args = expr.arguments.map(a => evaluate(a, env));

    return call_callable(func, args, this_val);
};

const evaluate_member_expression = (expr: MemberExpression, env: Environment): RuntimeValue =>
{
    const object = evaluate(expr.object, env);
    const valid_members = [RuntimeValueType.Map];

    if (valid_members.includes(object.type))
    {
        const map = object as MapValue;
        const property = map.elements.find(x => (x.key as StringValue).value === expr.property.name);
        if (property)
        {
            return property.value;
        }

        throw_exception({
            type:    "Runtime",
            message: `Key '${expr.property.name}' does not exist on Map.`
        });
    }

    if (object.type === RuntimeValueType.Error)
    {
        const error = object as ErrorValue;
        const property = expr.property.name;

        if (property === "message")
        {
            return {type: RuntimeValueType.String, value: error.message} as StringValue;
        }
        if (property === "type")
        {
            return {type: RuntimeValueType.String, value: error.error_type || "Runtime"} as StringValue;
        }

        throw_exception({
            type:    "Runtime",
            message: `Property '${property}' does not exist on Error. Available properties: message, type.`
        });
    }

    if (object.type === RuntimeValueType.Range)
    {
        const range = object as RangeValue;
        const property = expr.property.name;

        if (property === "start")
        {
            return range.start;
        }
        if (property === "end")
        {
            return range.end;
        }
        if (property === "step")
        {
            return range.step ?? {type: RuntimeValueType.Number, value: 1};
        }

        throw_exception({
            type:    "Runtime",
            message: `Property '${property}' does not exist on Range. Available properties: start, end, step.`
        });
    }

    if (object.type !== RuntimeValueType.Struct)
    {
        throw_exception({
            type:    "Runtime",
            message: "Member access is only allowed on structs."
        });
    }

    const struct = object as StructValue;
    const property = expr.property.name;

    if (!struct.properties.has(property))
    {
        throw_exception({
            type:    "Runtime",
            message: `Property '${property}' does not exist on struct '${struct.identifier}'.`
        });
    }

    return struct.properties.get(property)!;
};

const evaluate_static_member_expression = (expr: StaticMemberExpression, env: Environment): RuntimeValue =>
{
    const object = evaluate(expr.object, env);
    const property = expr.property.name;

    const valid_members = [RuntimeValueType.Array, RuntimeValueType.Set, RuntimeValueType.Error, RuntimeValueType.Range, RuntimeValueType.Map];

    if (valid_members.includes(object.type))
    {
        const ns_name = object.type.toString();
        const ns = env.lookup(ns_name) as StructValue;

        if (ns.methods.has(property))
        {
            return ns.methods.get(property)!;
        }

        throw_exception({
            type:    "Runtime",
            message: `Method '${property}' does not exist on ${ns_name}.`
        });
    }

    if (object.type !== RuntimeValueType.Struct)
    {
        throw_exception({
            type:    "Runtime",
            message: "Static member access is only allowed on structs, arrays, and sets."
        });
    }

    const struct = object as StructValue;

    if (struct.is_declaration)
    {
        if (property === "new")
        {
            if (struct.methods.has("new"))
            {
                return struct.methods.get("new")!;
            }
            else
            {
                throw_exception({
                    type:    "Runtime",
                    message: `Struct '${struct.identifier}' does not have a '::new' method.`
                });
            }
        }
        else
        {
            throw_exception({
                type:    "Runtime",
                message: `Cannot call '${struct.identifier}::${property}'. Only '::new' is allowed on the struct declaration itself.`
            });
        }
    }

    if (struct.methods.has(property))
    {
        return struct.methods.get(property)!;
    }

    if (env.has("Struct"))
    {
        const baseStruct = env.lookup("Struct") as StructValue;
        if (baseStruct.methods.has(property))
        {
            return baseStruct.methods.get(property)!;
        }
    }


    if (struct.methods.has(property))
    {
        return struct.methods.get(property)!;
    }

    const baseStruct = env.lookup("Struct") as StructValue | undefined;
    if (baseStruct && baseStruct.methods.has(property))
    {
        return baseStruct.methods.get(property)!;
    }

    if (struct.properties.has(property))
    {
        throw_exception({
            type:    "Runtime",
            message: `'${property}' is a field on '${struct.identifier}', not a method. Use '${struct.identifier}.${property}' instead of '::'.`
        });
    }

    throw_exception({
        type:    "Runtime",
        message: `Method '${property}' does not exist on '${struct.identifier}'.`
    });
    return {type: RuntimeValueType.Null, value: null};
};

const evaluate_index_expression = (expr: IndexExpression, env: Environment): RuntimeValue =>
{
    const object = evaluate(expr.object, env);
    const index = evaluate(expr.index, env);

    // Slicing with a range, e.g. arr[1..5]
    if (index.type === RuntimeValueType.Range)
    {
        const {start: startVal, end: endVal, step, epsilon} = get_range_iteration(index as RangeValue);

        if (object.type === RuntimeValueType.Array || object.type === RuntimeValueType.Set)
        {
            const elements = (object as ArrayValue).elements;
            const length = elements.length;
            const start = startVal < 0 ? length + startVal : startVal;
            const end = endVal < 0 ? length + endVal : endVal;
            const sliced: RuntimeValue[] = [];

            for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
            {
                if (i >= 0 && i < length)
                {
                    sliced.push(elements[i]!);
                }
            }

            return {
                type:     object.type,
                elements: sliced
            } as ArrayValue | SetValue;
        }

        if (object.type === RuntimeValueType.String)
        {
            const value = (object as StringValue).value;
            const length = value.length;
            const start = startVal < 0 ? length + startVal : startVal;
            const end = endVal < 0 ? length + endVal : endVal;
            const sliced: string[] = [];

            for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
            {
                if (i >= 0 && i < length)
                {
                    sliced.push(value[i]!);
                }
            }

            return {
                type:  RuntimeValueType.String,
                value: sliced.join("")
            } as StringValue;
        }

        throw_exception({
            type:    "Runtime",
            message: "Range indexing is only allowed on arrays, sets, and strings."
        });
    }

    // Indexing for Arrays
    if (object.type === RuntimeValueType.Array || object.type === RuntimeValueType.Set)
    {
        const arr_or_set = object.type === RuntimeValueType.Array ? 'Array' : 'Set';
        if (index.type !== RuntimeValueType.Number)
        {
            throw_exception({
                type:    "Runtime",
                message: `${arr_or_set} index must be a number.`
            });
        }

        const array = object as ArrayValue;
        const idx = (index as NumberValue).value;
        const length = array.elements.length
        if (idx < -length || idx >= length)
        {
            throw_exception({
                type:    "OutOfBounds",
                message: `${arr_or_set} index ${idx} is out of bounds (length ${array.elements.length}).`
            });
        }

        return array.elements.at(idx) ?? {type: RuntimeValueType.Null, value: null};
    }
    // Indexing for Structs (map like key access)
    else if (object.type === RuntimeValueType.Struct)
    {
        if (index.type !== RuntimeValueType.String)
        {
            throw_exception({
                type:    "Runtime",
                message: "Struct keys must be strings."
            });
        }
        const struct = object as StructValue;
        const key = (index as StringValue).value;

        if (!struct.properties.has(key))
        {
            throw_exception({
                type:    "Runtime",
                message: `Property '${key}' does not exist on struct '${struct.identifier}'.`
            });
        }
        return struct.properties.get(key)!;
    }
    // Actual maps
    else if (object.type === RuntimeValueType.Map)
    {
        const m = object as MapValue;
        const key = index;
        const idx = m.elements.findIndex(el => is_equal(el.key, key));

        if (idx !== -1) return m.elements[idx]!.value;
        return {type: RuntimeValueType.Null, value: null};
    }
    else if (object.type === RuntimeValueType.String)
    {
        const s = (object as StringValue).value;
        const i = (index as NumberValue).value;
        const char = s.at(i);
        return char ? {type: RuntimeValueType.String, value: char} : {
            type:  RuntimeValueType.Null,
            value: null
        } as NullValue;
    }
    else
    {
        throw_exception({
            type:    "Runtime",
            message: "Indexing is only allowed on arrays, sets, maps, structs and strings."
        });
    }
    // fallback
    return {type: RuntimeValueType.Null, value: null};
};

const evaluate_assignment_expression = (expr: AssignmentExpression, env: Environment): RuntimeValue =>
{
    const right = evaluate(expr.right, env);
    const operator = expr.operator || "=";

    const compute_new_value = (current: RuntimeValue): RuntimeValue =>
    {
        if (operator === "=") return right;

        if (operator === "??=")
        {
            return current.type === RuntimeValueType.Null ? right : current;
        }

        if (operator === "+=" && current.type === RuntimeValueType.String)
        {
            return {
                type:  RuntimeValueType.String,
                value: (current as StringValue).value + stringify_value(right)
            } as StringValue;
        }

        if (operator === "+=")
        {
            const concatenated = concatenate_collections(current, right);
            if (concatenated) return concatenated;
        }

        if (current.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
        {
            const l = (current as NumberValue).value;
            const r = (right as NumberValue).value;
            let result = 0;

            switch (operator)
            {
                case "+=":
                    result = l + r;
                    break;
                case "-=":
                    result = l - r;
                    break;
                case "*=":
                    result = l * r;
                    break;
                case "/=":
                    result = l / r;
                    break;
                case "%=":
                    result = l % r;
                    break;
                case "^=":
                    result = l ** r;
                    break;
                default:
                    throw_exception({
                        type:    "Runtime",
                        message: `Unsupported assignment operator '${operator}'.`
                    });
            }

            return {type: RuntimeValueType.Number, value: result};
        }

        throw_exception({
            type:    "Runtime",
            message: `Operator '${operator}' cannot be applied to types ${current.type} and ${right.type}.`
        });
        return {type: RuntimeValueType.Null, value: null};
    };

    const assign_to_map = (m: MapValue, key: RuntimeValue, val: RuntimeValue): RuntimeValue =>
    {
        if (m.is_immutable)
        {
            throw_exception({
                type:    "Runtime",
                message: `Cannot assign to key of immutable map.`
            });
        }

        const idx = m.elements.findIndex(el => is_equal(el.key, key));
        if (idx !== -1)
        {
            const next = compute_new_value(m.elements[idx]!.value);
            m.elements[idx]!.value = next;
            return next;
        }

        const initial = operator === "??=" ? right : val;
        m.elements.push({key, value: initial});
        return initial;
    };

    const assign_to_struct = (struct: StructValue, key: string, val: RuntimeValue): RuntimeValue =>
    {
        if (struct.is_immutable)
        {
            throw_exception({type: "Runtime", message: `Cannot assign to property of immutable struct.`});
        }

        const struct_def = structs.get(struct.identifier);
        const field_def = struct_def?.find(f => f.name === key);
        if (!field_def)
        {
            throw_exception({
                type:    "Runtime",
                message: `Property '${key}' does not exist on struct '${struct.identifier}'.`
            });
        }

        const next = operator === "="
            ? val
            : compute_new_value(struct.properties.get(key) ?? {type: RuntimeValueType.Null, value: null});

        if (field_def!.type_annotation)
        {
            validate_runtime_type(next, field_def!.type_annotation.names, `assignment to struct property '${key}'`);
        }

        struct.properties.set(key, next);
        return next;
    };

    if (expr.left.type === NodeType.Identifier)
    {
        const name = (expr.left as Identifier).name;
        if (operator === "=")
        {
            return env.assign(name, right);
        }
        const current = env.lookup(name);
        return env.assign(name, compute_new_value(current));
    }

    if (expr.left.type === NodeType.MemberExpression)
    {
        const member = expr.left as MemberExpression;
        const object = evaluate(member.object, env);

        if (object.type === RuntimeValueType.Map)
        {
            const key: StringValue = {type: RuntimeValueType.String, value: member.property.name};
            return assign_to_map(object as MapValue, key, right);
        }

        if (object.type === RuntimeValueType.Struct)
        {
            return assign_to_struct(object as StructValue, member.property.name, right);
        }

        throw_exception({type: "Runtime", message: "Member assignment is only allowed on structs or maps."});
    }

    if (expr.left.type === NodeType.IndexExpression)
    {
        const index_expr = expr.left as IndexExpression;
        const object = evaluate(index_expr.object, env);
        const index = evaluate(index_expr.index, env);

        if (object.type === RuntimeValueType.Array)
        {
            const array = object as ArrayValue;
            if (array.is_immutable)
            {
                throw_exception({
                    type:    "Runtime",
                    message: `Cannot assign to index of immutable array.`
                });
            }
            if (index.type !== RuntimeValueType.Number)
            {
                throw_exception({
                    type:    "Runtime",
                    message: "Array index must be a number."
                });
            }

            const idx = (index as NumberValue).value;
            if (!Number.isInteger(idx) || idx < 0 || idx >= array.elements.length)
            {
                throw_exception({
                    type:    "OutOfBounds",
                    message: `Array index ${idx} is out of bounds.`
                });
            }

            const next = operator === "=" ? right : compute_new_value(array.elements[idx]!);
            array.elements[idx] = next;
            return next;
        }

        if (object.type === RuntimeValueType.Map)
        {
            return assign_to_map(object as MapValue, deep_copy(index), right);
        }

        if (object.type === RuntimeValueType.Struct)
        {
            if (index.type !== RuntimeValueType.String)
            {
                throw_exception({
                    type:    "Runtime",
                    message: "Struct keys must be strings."
                });
            }
            return assign_to_struct(object as StructValue, (index as StringValue).value, right);
        }

        throw_exception({type: "Runtime", message: "Index assignment is only allowed on arrays, maps, and structs."});
    }

    throw_exception({type: "Runtime", message: "Invalid assignment target."});
    return {type: RuntimeValueType.Null, value: null};
};

// ── Compiled execution ───────────────────────────────────────────────────────
// The AST is compiled once into a tree of closures. Each node keeps the exact
// runtime behaviour of the interpreter above, but avoids dispatching on
// node.type for every execution.

type CompiledExpression = (env: Environment) => RuntimeValue;
type CompiledStatement = (env: Environment) => RuntimeValue;
type CompiledProgram = (env: Environment) => RuntimeValue;

const compiled_expression_cache = new WeakMap<Expression, CompiledExpression>();
const compiled_statement_cache = new WeakMap<Statement, CompiledStatement>();
const compiled_program_cache = new WeakMap<Program, CompiledProgram>();

const empty_null = (): NullValue => ({type: RuntimeValueType.Null, value: null});

const attach_compiled_error_location = (
    e: unknown,
    node: { line?: Number; column?: Number },
    env: Environment
): void =>
{
    if (e instanceof FleurError)
    {
        const errVal = e.value as ErrorValue;
        if (!errVal.line && node.line) errVal.line = Number(node.line);
        if (!errVal.column && node.column) errVal.column = Number(node.column);
        if (!errVal.source && env.source) errVal.source = env.source;
        if (!errVal.file && env.file) errVal.file = env.file;
    }
};

const make_compiled_expression = (expr: Expression, raw: CompiledExpression): CompiledExpression =>
{
    return (env: Environment): RuntimeValue =>
    {
        try
        {
            const res = raw(env);
            if (res === undefined) return empty_null();
            if (res.type === RuntimeValueType.Number && Number.isNaN((res as NumberValue).value))
            {
                return empty_null();
            }
            return res;
        }
        catch (e)
        {
            attach_compiled_error_location(e, expr, env);
            throw e;
        }
    };
};

const make_compiled_statement = (stmt: Statement, raw: CompiledStatement): CompiledStatement =>
{
    return (env: Environment): RuntimeValue =>
    {
        try
        {
            return raw(env);
        }
        catch (e)
        {
            attach_compiled_error_location(e, stmt, env);
            throw e;
        }
    };
};

const make_binary_operator = (
    operator: string
): ((left: RuntimeValue, right: RuntimeValue) => RuntimeValue) =>
{
    switch (operator)
    {
        case "+":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.String)
                {
                    return {
                        type:  RuntimeValueType.String,
                        value: (left as StringValue).value + stringify_value(right)
                    } as StringValue;
                }

                const concatenated = concatenate_collections(left, right);
                if (concatenated) return concatenated;

                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Number,
                        value: (left as NumberValue).value + (right as NumberValue).value
                    } as NumberValue;
                }

                throw_exception({
                    type:    "Runtime",
                    message: `Operator '+' cannot be applied to types ${left.type} and ${right.type}.`
                });
                return empty_null();
            };

        case "-":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Number,
                        value: (left as NumberValue).value - (right as NumberValue).value
                    } as NumberValue;
                }
                throw_exception({
                    type:    "Runtime",
                    message: `Operator '-' cannot be applied to types ${left.type} and ${right.type}.`
                });
                return empty_null();
            };

        case "*":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Number,
                        value: (left as NumberValue).value * (right as NumberValue).value
                    } as NumberValue;
                }
                throw_exception({type: "Runtime", message: `Operator '*' can only be applied to numbers.`});
                return empty_null();
            };

        case "^":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Number,
                        value: Math.pow((left as NumberValue).value, (right as NumberValue).value)
                    } as NumberValue;
                }
                throw_exception({type: "Runtime", message: `Operator '^' can only be applied to numbers.`});
                return empty_null();
            };

        case "/":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    const left_val = (left as NumberValue).value;
                    const right_val = (right as NumberValue).value;
                    if (right_val === 0) return throw_exception({
                        type:    "Runtime",
                        message: "Impossible to divide by 0"
                    });
                    return {type: RuntimeValueType.Number, value: left_val / right_val} as NumberValue;
                }
                throw_exception({type: "Runtime", message: `Operator '/' can only be applied to numbers.`});
                return empty_null();
            };

        case "%":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    const left_val = (left as NumberValue).value;
                    const right_val = (right as NumberValue).value;
                    if (right_val === 0) return throw_exception({
                        type:    "Runtime",
                        message: "Impossible to % by 0"
                    });
                    return {type: RuntimeValueType.Number, value: left_val % right_val} as NumberValue;
                }
                throw_exception({type: "Runtime", message: `Operator '%' can only be applied to numbers.`});
                return empty_null();
            };

        case "==":
            return (left, right) => ({type: RuntimeValueType.Boolean, value: is_equal(left, right)}) as BooleanValue;

        case "!=":
            return (left, right) => ({type: RuntimeValueType.Boolean, value: !is_equal(left, right)}) as BooleanValue;

        case "is":
            return (left, right) => ({type: RuntimeValueType.Boolean, value: left === right}) as BooleanValue;

        case "<":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Boolean,
                        value: (left as NumberValue).value < (right as NumberValue).value
                    } as BooleanValue;
                }
                throw_exception({type: "Runtime", message: `Operator '<' can only be applied to numbers.`});
                return empty_null();
            };

        case "<=":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Boolean,
                        value: (left as NumberValue).value <= (right as NumberValue).value
                    } as BooleanValue;
                }
                throw_exception({type: "Runtime", message: `Operator '<=' can only be applied to numbers.`});
                return empty_null();
            };

        case ">":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Boolean,
                        value: (left as NumberValue).value > (right as NumberValue).value
                    } as BooleanValue;
                }
                throw_exception({type: "Runtime", message: `Operator '>' can only be applied to numbers.`});
                return empty_null();
            };

        case ">=":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Boolean,
                        value: (left as NumberValue).value >= (right as NumberValue).value
                    } as BooleanValue;
                }
                throw_exception({type: "Runtime", message: `Operator '>=' can only be applied to numbers.`});
                return empty_null();
            };

        case "xor":
            return (left, right) => ({
                type:  RuntimeValueType.Boolean,
                value: is_truthy(left) !== is_truthy(right)
            }) as BooleanValue;

        case "band":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Number,
                        value: (left as NumberValue).value & (right as NumberValue).value
                    } as NumberValue;
                }
                throw_exception({type: "Runtime", message: `Operator 'band' can only be applied to numbers.`});
                return empty_null();
            };

        case "bor":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Number,
                        value: (left as NumberValue).value | (right as NumberValue).value
                    } as NumberValue;
                }
                throw_exception({type: "Runtime", message: `Operator 'bor' can only be applied to numbers.`});
                return empty_null();
            };

        case "bxor":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Number,
                        value: (left as NumberValue).value ^ (right as NumberValue).value
                    } as NumberValue;
                }
                throw_exception({type: "Runtime", message: `Operator 'bxor' can only be applied to numbers.`});
                return empty_null();
            };

        case "bshl":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Number,
                        value: (left as NumberValue).value << (right as NumberValue).value
                    } as NumberValue;
                }
                throw_exception({type: "Runtime", message: `Operator 'bshl' can only be applied to numbers.`});
                return empty_null();
            };

        case "bshr":
            return (left, right) =>
            {
                if (left.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
                {
                    return {
                        type:  RuntimeValueType.Number,
                        value: (left as NumberValue).value >> (right as NumberValue).value
                    } as NumberValue;
                }
                throw_exception({type: "Runtime", message: `Operator 'bshr' can only be applied to numbers.`});
                return empty_null();
            };

        default:
            return () =>
            {
                throw_exception({
                    type:    "Runtime",
                    message: `Unknown operator: ${operator}`
                });
                return empty_null();
            };
    }
};

const compute_assignment_value = (
    operator: string,
    current: RuntimeValue,
    right: RuntimeValue
): RuntimeValue =>
{
    if (operator === "=") return right;

    if (operator === "??=")
    {
        return current.type === RuntimeValueType.Null ? right : current;
    }

    if (operator === "+=" && current.type === RuntimeValueType.String)
    {
        return {
            type:  RuntimeValueType.String,
            value: (current as StringValue).value + stringify_value(right)
        } as StringValue;
    }

    if (operator === "+=")
    {
        const concatenated = concatenate_collections(current, right);
        if (concatenated) return concatenated;
    }

    if (current.type === RuntimeValueType.Number && right.type === RuntimeValueType.Number)
    {
        const l = (current as NumberValue).value;
        const r = (right as NumberValue).value;
        let result = 0;

        switch (operator)
        {
            case "+=":
                result = l + r;
                break;
            case "-=":
                result = l - r;
                break;
            case "*=":
                result = l * r;
                break;
            case "/=":
                result = l / r;
                break;
            case "%=":
                result = l % r;
                break;
            case "^=":
                result = l ** r;
                break;
            default:
                throw_exception({
                    type:    "Runtime",
                    message: `Unsupported assignment operator '${operator}'.`
                });
        }

        return {type: RuntimeValueType.Number, value: result};
    }

    throw_exception({
        type:    "Runtime",
        message: `Operator '${operator}' cannot be applied to types ${current.type} and ${right.type}.`
    });
    return empty_null();
};

const assign_compiled_to_map = (
    m: MapValue,
    key: RuntimeValue,
    val: RuntimeValue,
    operator: string,
    right: RuntimeValue
): RuntimeValue =>
{
    if (m.is_immutable)
    {
        throw_exception({
            type:    "Runtime",
            message: `Cannot assign to key of immutable map.`
        });
    }

    const idx = m.elements.findIndex(el => is_equal(el.key, key));
    if (idx !== -1)
    {
        const next = compute_assignment_value(operator, m.elements[idx]!.value, right);
        m.elements[idx]!.value = next;
        return next;
    }

    const initial = operator === "??=" ? right : val;
    m.elements.push({key, value: initial});
    return initial;
};

const assign_compiled_to_struct = (
    struct: StructValue,
    key: string,
    val: RuntimeValue,
    operator: string,
    right: RuntimeValue
): RuntimeValue =>
{
    if (struct.is_immutable)
    {
        throw_exception({type: "Runtime", message: `Cannot assign to property of immutable struct.`});
    }

    const struct_def = structs.get(struct.identifier);
    const field_def = struct_def?.find(f => f.name === key);
    if (!field_def)
    {
        throw_exception({
            type:    "Runtime",
            message: `Property '${key}' does not exist on struct '${struct.identifier}'.`
        });
    }

    const next = operator === "="
        ? val
        : compute_assignment_value(operator, struct.properties.get(key) ?? empty_null(), right);

    if (field_def!.type_annotation)
    {
        validate_runtime_type(next, field_def!.type_annotation.names, `assignment to struct property '${key}'`);
    }

    struct.properties.set(key, next);
    return next;
};

const compile_call_expression = (expr: CallExpression): CompiledExpression =>
{
    const arg_fns = expr.arguments.map(compile_expression);

    if (expr.callee.type === NodeType.StaticMemberExpression)
    {
        const member = expr.callee as StaticMemberExpression;
        const object_fn = compile_expression(member.object);
        const property = member.property.name;

        return (env: Environment): RuntimeValue =>
        {
            const object = object_fn(env);
            let func: RuntimeValue;
            let this_val: RuntimeValue | null = null;

            if ([RuntimeValueType.Array, RuntimeValueType.Set, RuntimeValueType.Error, RuntimeValueType.Range, RuntimeValueType.Map].includes(object.type))
            {
                const ns_name = object.type.toString();
                const ns = env.lookup(ns_name) as StructValue;

                if (ns.methods.has(property))
                {
                    func = ns.methods.get(property)!;
                    this_val = object;
                }
                else
                {
                    throw_exception({
                        type:    "Runtime",
                        message: `Method '${property}' does not exist on ${ns_name}.`
                    });
                }
            }
            else if (object.type === RuntimeValueType.Struct)
            {
                const struct = object as StructValue;
                if (struct.is_declaration)
                {
                    if (property === "new")
                    {
                        if (struct.methods.has("new"))
                        {
                            func = struct.methods.get("new")!;
                            this_val = struct;
                        }
                        else
                        {
                            throw_exception({
                                type:    "Runtime",
                                message: `Struct '${struct.identifier}' does not have a '::new' method.`
                            });
                        }
                    }
                    else
                    {
                        throw_exception({
                            type:    "Runtime",
                            message: `Method '${property}' cannot be called on the struct '${struct.identifier}' itself. Only '::new' is allowed as a static method.`
                        });
                    }
                }
                else
                {
                    if (struct.methods.has(property))
                    {
                        func = struct.methods.get(property)!;
                        this_val = struct;
                    }
                    else
                    {
                        let found = false;
                        if (env.has("Struct"))
                        {
                            const baseStruct = env.lookup("Struct") as StructValue;
                            if (baseStruct.methods.has(property))
                            {
                                func = baseStruct.methods.get(property)!;
                                this_val = struct;
                                found = true;
                            }
                        }
                        if (!found)
                        {
                            throw_exception({
                                type:    "Runtime",
                                message: `Method '${property}' does not exist on '${struct.identifier}'.`
                            });
                        }
                    }
                }
            }
            else
            {
                func = evaluate_static_member_expression(member, env);
            }

            const args = arg_fns.map(fn => fn(env));
            return call_callable(func!, args, this_val);
        };
    }

    if (expr.callee.type === NodeType.MemberExpression)
    {
        const member = expr.callee as MemberExpression;
        const object_fn = compile_expression(member.object);
        const property = member.property.name;

        return (env: Environment): RuntimeValue =>
        {
            const object = object_fn(env);
            let func: RuntimeValue;

            if (object.type === RuntimeValueType.Struct)
            {
                const struct = object as StructValue;
                if (struct.properties.has(property))
                {
                    func = struct.properties.get(property)!;
                }
                else
                {
                    throw_exception({
                        type:    "Runtime",
                        message: `Property '${property}' does not exist on struct '${struct.identifier}'. Use '::' for methods.`
                    });
                }
            }
            else
            {
                func = evaluate_member_expression(member, env);
            }

            const args = arg_fns.map(fn => fn(env));
            return call_callable(func!, args, null);
        };
    }

    const callee_fn = compile_expression(expr.callee);
    return (env: Environment): RuntimeValue =>
    {
        const func = callee_fn(env);
        const args = arg_fns.map(fn => fn(env));
        return call_callable(func, args, null);
    };
};

const compile_member_expression = (expr: MemberExpression): CompiledExpression =>
{
    const object_fn = compile_expression(expr.object);
    const property = expr.property.name;

    return (env: Environment): RuntimeValue =>
    {
        const object = object_fn(env);

        if (object.type === RuntimeValueType.Map)
        {
            const map = object as MapValue;
            const found = map.elements.find(x => (x.key as StringValue).value === property);
            if (found)
            {
                return found.value;
            }

            throw_exception({
                type:    "Runtime",
                message: `Key '${property}' does not exist on Map.`
            });
        }

        if (object.type === RuntimeValueType.Error)
        {
            const error = object as ErrorValue;
            if (property === "message")
            {
                return {type: RuntimeValueType.String, value: error.message} as StringValue;
            }
            if (property === "type")
            {
                return {type: RuntimeValueType.String, value: error.error_type || "Runtime"} as StringValue;
            }

            throw_exception({
                type:    "Runtime",
                message: `Property '${property}' does not exist on Error. Available properties: message, type.`
            });
        }

        if (object.type === RuntimeValueType.Range)
        {
            const range = object as RangeValue;
            if (property === "start") return range.start;
            if (property === "end") return range.end;
            if (property === "step") return range.step ?? {type: RuntimeValueType.Number, value: 1};

            throw_exception({
                type:    "Runtime",
                message: `Property '${property}' does not exist on Range. Available properties: start, end, step.`
            });
        }

        if (object.type !== RuntimeValueType.Struct)
        {
            throw_exception({
                type:    "Runtime",
                message: "Member access is only allowed on structs."
            });
        }

        const struct = object as StructValue;
        if (!struct.properties.has(property))
        {
            throw_exception({
                type:    "Runtime",
                message: `Property '${property}' does not exist on struct '${struct.identifier}'.`
            });
        }

        return struct.properties.get(property)!;
    };
};

const compile_static_member_expression = (expr: StaticMemberExpression): CompiledExpression =>
{
    const object_fn = compile_expression(expr.object);
    const property = expr.property.name;

    return (env: Environment): RuntimeValue =>
    {
        const object = object_fn(env);

        if ([RuntimeValueType.Array, RuntimeValueType.Set, RuntimeValueType.Error, RuntimeValueType.Range, RuntimeValueType.Map].includes(object.type))
        {
            const ns_name = object.type.toString();
            const ns = env.lookup(ns_name) as StructValue;

            if (ns.methods.has(property))
            {
                return ns.methods.get(property)!;
            }

            throw_exception({
                type:    "Runtime",
                message: `Method '${property}' does not exist on ${ns_name}.`
            });
        }

        if (object.type !== RuntimeValueType.Struct)
        {
            throw_exception({
                type:    "Runtime",
                message: "Static member access is only allowed on structs, arrays, and sets."
            });
        }

        const struct = object as StructValue;

        if (struct.is_declaration)
        {
            if (property === "new")
            {
                if (struct.methods.has("new"))
                {
                    return struct.methods.get("new")!;
                }
                throw_exception({
                    type:    "Runtime",
                    message: `Struct '${struct.identifier}' does not have a '::new' method.`
                });
            }
            throw_exception({
                type:    "Runtime",
                message: `Cannot call '${struct.identifier}::${property}'. Only '::new' is allowed on the struct declaration itself.`
            });
        }

        if (struct.methods.has(property))
        {
            return struct.methods.get(property)!;
        }

        if (env.has("Struct"))
        {
            const baseStruct = env.lookup("Struct") as StructValue;
            if (baseStruct.methods.has(property))
            {
                return baseStruct.methods.get(property)!;
            }
        }

        if (struct.properties.has(property))
        {
            throw_exception({
                type:    "Runtime",
                message: `'${property}' is a field on '${struct.identifier}', not a method. Use '${struct.identifier}.${property}' instead of '::'.`
            });
        }

        throw_exception({
            type:    "Runtime",
            message: `Method '${property}' does not exist on '${struct.identifier}'.`
        });
        return empty_null();
    };
};

const compile_index_expression = (expr: IndexExpression): CompiledExpression =>
{
    const object_fn = compile_expression(expr.object);
    const index_fn = compile_expression(expr.index);

    return (env: Environment): RuntimeValue =>
    {
        const object = object_fn(env);
        const index = index_fn(env);

        if (index.type === RuntimeValueType.Range)
        {
            const {start: startVal, end: endVal, step, epsilon} = get_range_iteration(index as RangeValue);

            if (object.type === RuntimeValueType.Array || object.type === RuntimeValueType.Set)
            {
                const elements = (object as ArrayValue).elements;
                const length = elements.length;
                const start = startVal < 0 ? length + startVal : startVal;
                const end = endVal < 0 ? length + endVal : endVal;
                const sliced: RuntimeValue[] = [];

                for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
                {
                    if (i >= 0 && i < length)
                    {
                        sliced.push(elements[i]!);
                    }
                }

                return {
                    type:     object.type,
                    elements: sliced
                } as ArrayValue | SetValue;
            }

            if (object.type === RuntimeValueType.String)
            {
                const value = (object as StringValue).value;
                const length = value.length;
                const start = startVal < 0 ? length + startVal : startVal;
                const end = endVal < 0 ? length + endVal : endVal;
                const sliced: string[] = [];

                for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
                {
                    if (i >= 0 && i < length)
                    {
                        sliced.push(value[i]!);
                    }
                }

                return {
                    type:  RuntimeValueType.String,
                    value: sliced.join("")
                } as StringValue;
            }

            throw_exception({
                type:    "Runtime",
                message: "Range indexing is only allowed on arrays, sets, and strings."
            });
        }

        if (object.type === RuntimeValueType.Array || object.type === RuntimeValueType.Set)
        {
            const arr_or_set = object.type === RuntimeValueType.Array ? 'Array' : 'Set';
            if (index.type !== RuntimeValueType.Number)
            {
                throw_exception({
                    type:    "Runtime",
                    message: `${arr_or_set} index must be a number.`
                });
            }

            const array = object as ArrayValue;
            const idx = (index as NumberValue).value;
            const length = array.elements.length;
            if (idx < -length || idx >= length)
            {
                throw_exception({
                    type:    "OutOfBounds",
                    message: `${arr_or_set} index ${idx} is out of bounds (length ${array.elements.length}).`
                });
            }

            return array.elements.at(idx) ?? empty_null();
        }

        if (object.type === RuntimeValueType.Struct)
        {
            if (index.type !== RuntimeValueType.String)
            {
                throw_exception({
                    type:    "Runtime",
                    message: "Struct keys must be strings."
                });
            }
            const struct = object as StructValue;
            const key = (index as StringValue).value;

            if (!struct.properties.has(key))
            {
                throw_exception({
                    type:    "Runtime",
                    message: `Property '${key}' does not exist on struct '${struct.identifier}'.`
                });
            }
            return struct.properties.get(key)!;
        }

        if (object.type === RuntimeValueType.Map)
        {
            const m = object as MapValue;
            const idx = m.elements.findIndex(el => is_equal(el.key, index));
            if (idx !== -1) return m.elements[idx]!.value;
            return empty_null();
        }

        if (object.type === RuntimeValueType.String)
        {
            const s = (object as StringValue).value;
            const i = (index as NumberValue).value;
            const char = s.at(i);
            return char ? {type: RuntimeValueType.String, value: char} : empty_null();
        }

        throw_exception({
            type:    "Runtime",
            message: "Indexing is only allowed on arrays, sets, maps, structs and strings."
        });
        return empty_null();
    };
};

const compile_assignment_expression = (expr: AssignmentExpression): CompiledExpression =>
{
    const right_fn = compile_expression(expr.right);
    const operator = expr.operator || "=";

    if (expr.left.type === NodeType.Identifier)
    {
        const name = (expr.left as Identifier).name;
        return (env: Environment): RuntimeValue =>
        {
            const right = right_fn(env);
            if (operator === "=")
            {
                return env.assign(name, right);
            }
            const current = env.lookup(name);
            return env.assign(name, compute_assignment_value(operator, current, right));
        };
    }

    if (expr.left.type === NodeType.MemberExpression)
    {
        const member = expr.left as MemberExpression;
        const object_fn = compile_expression(member.object);
        const property = member.property.name;

        return (env: Environment): RuntimeValue =>
        {
            const right = right_fn(env);
            const object = object_fn(env);

            if (object.type === RuntimeValueType.Map)
            {
                const key: StringValue = {type: RuntimeValueType.String, value: property};
                return assign_compiled_to_map(object as MapValue, key, right, operator, right);
            }

            if (object.type === RuntimeValueType.Struct)
            {
                return assign_compiled_to_struct(object as StructValue, property, right, operator, right);
            }

            throw_exception({type: "Runtime", message: "Member assignment is only allowed on structs or maps."});
            return empty_null();
        };
    }

    if (expr.left.type === NodeType.IndexExpression)
    {
        const index_expr = expr.left as IndexExpression;
        const object_fn = compile_expression(index_expr.object);
        const index_fn = compile_expression(index_expr.index);

        return (env: Environment): RuntimeValue =>
        {
            const right = right_fn(env);
            const object = object_fn(env);
            const index = index_fn(env);

            if (object.type === RuntimeValueType.Array)
            {
                const array = object as ArrayValue;
                if (array.is_immutable)
                {
                    throw_exception({
                        type:    "Runtime",
                        message: `Cannot assign to index of immutable array.`
                    });
                }
                if (index.type !== RuntimeValueType.Number)
                {
                    throw_exception({
                        type:    "Runtime",
                        message: "Array index must be a number."
                    });
                }

                const idx = (index as NumberValue).value;
                if (!Number.isInteger(idx) || idx < 0 || idx >= array.elements.length)
                {
                    throw_exception({
                        type:    "OutOfBounds",
                        message: `Array index ${idx} is out of bounds.`
                    });
                }

                const next = operator === "="
                    ? right
                    : compute_assignment_value(operator, array.elements[idx]!, right);
                array.elements[idx] = next;
                return next;
            }

            if (object.type === RuntimeValueType.Map)
            {
                return assign_compiled_to_map(object as MapValue, deep_copy(index), right, operator, right);
            }

            if (object.type === RuntimeValueType.Struct)
            {
                if (index.type !== RuntimeValueType.String)
                {
                    throw_exception({
                        type:    "Runtime",
                        message: "Struct keys must be strings."
                    });
                }
                return assign_compiled_to_struct(object as StructValue, (index as StringValue).value, right, operator, right);
            }

            throw_exception({type: "Runtime", message: "Index assignment is only allowed on arrays, maps, and structs."});
            return empty_null();
        };
    }

    return () =>
    {
        throw_exception({type: "Runtime", message: "Invalid assignment target."});
        return empty_null();
    };
};

const compile_struct_literal = (expr: StructLiteral): CompiledExpression =>
{
    const properties_compiled = expr.properties.map(prop => ({
        name:  prop.name,
        value: compile_expression(prop.value)
    }));
    const provided_fields = new Set(expr.properties.map(prop => prop.name));

    return (env: Environment): RuntimeValue =>
    {
        const expected_fields = structs.get(expr.identifier);
        if (!expected_fields)
        {
            throw_exception({
                type:    "Runtime",
                message: `Struct '${expr.identifier}' is not defined.`
            });
        }

        const missing_fields: string[] = [];
        for (const field of expected_fields!)
        {
            if (!provided_fields.has(field.name))
            {
                missing_fields.push(field.name);
            }
        }
        if (missing_fields.length > 0)
        {
            return throw_exception({
                type:    "Runtime",
                message: `Missing required ${missing_fields.length > 1 ? 'properties' : 'property'} '${missing_fields.join(', ')}' when instantiating struct '${expr.identifier}'.`
            });
        }

        const unknown_fields: string[] = [];
        for (const prop of properties_compiled)
        {
            const field_def = expected_fields!.find(f => f.name === prop.name);
            if (!field_def)
            {
                unknown_fields.push(prop.name);
            }
        }
        if (unknown_fields.length > 0)
        {
            return throw_exception({
                type:    "Runtime",
                message: `Unknown ${unknown_fields.length > 1 ? 'properties' : 'property'} '${unknown_fields.join(', ')}' when instantiating struct '${expr.identifier}'.`
            });
        }

        const properties = new Map<string, RuntimeValue>();
        for (const prop of properties_compiled)
        {
            const evaluated_val = prop.value(env);
            const field_def = expected_fields!.find(f => f.name === prop.name);
            if (field_def?.type_annotation)
            {
                validate_runtime_type(evaluated_val, field_def.type_annotation.names, `struct '${expr.identifier}' property '${prop.name}'`);
            }
            properties.set(prop.name, evaluated_val);
        }

        return {
            type:           RuntimeValueType.Struct,
            identifier:     expr.identifier,
            properties,
            methods:        (env.lookup(expr.identifier) as StructValue).methods,
            is_declaration: false
        } as StructValue;
    };
};

const compile_when_expression = (expr: WhenExpression): CompiledExpression =>
{
    const subject_fn = compile_expression(expr.expression);
    const declaration_fns = (expr.declarations ?? []).map(decl => compile_statement(decl));
    const cases = expr.cases.map(case_ => ({
        is_else:   case_.value === "else",
        value_fn:  case_.value === "else" ? null : compile_expression(case_.value),
        body_fn:   compile_expression(case_.body)
    }));

    return (env: Environment): RuntimeValue =>
    {
        const val = subject_fn(env);
        const when_env = new Environment(env);
        for (const declaration_fn of declaration_fns)
        {
            declaration_fn(when_env);
        }

        for (const case_ of cases)
        {
            if (case_.is_else)
            {
                return case_.body_fn(when_env);
            }

            const case_value = case_.value_fn!(when_env);
            const matches = case_value.type === RuntimeValueType.Boolean && val.type !== RuntimeValueType.Boolean
                ? is_truthy(case_value)
                : is_equal(val, case_value);
            if (matches)
            {
                return case_.body_fn(when_env);
            }
        }

        return empty_null();
    };
};

const compile_expression = (expr: Expression): CompiledExpression =>
{
    const cached = compiled_expression_cache.get(expr);
    if (cached) return cached;

    let raw: CompiledExpression;

    switch (expr.type)
    {
        case NodeType.NumericLiteral:
        {
            const value = (expr as NumericLiteral).value;
            raw = () => ({type: RuntimeValueType.Number, value});
            break;
        }
        case NodeType.StringLiteral:
        {
            const value = (expr as StringLiteral).value;
            raw = () => ({type: RuntimeValueType.String, value});
            break;
        }
        case NodeType.BooleanLiteral:
        {
            const value = (expr as BooleanLiteral).value;
            raw = () => ({type: RuntimeValueType.Boolean, value});
            break;
        }
        case NodeType.NullLiteral:
        {
            raw = () => empty_null();
            break;
        }
        case NodeType.Identifier:
        {
            const name = (expr as Identifier).name;
            raw = (env) => env.lookup(name);
            break;
        }
        case NodeType.BinaryExpression:
        {
            const binary = expr as BinaryExpression;
            const operator = binary.operator;

            if (operator === "and")
            {
                const left_fn = compile_expression(binary.left);
                const right_fn = compile_expression(binary.right);
                raw = (env) =>
                {
                    const left = left_fn(env);
                    if (!is_truthy(left)) return left;
                    return right_fn(env);
                };
            }
            else if (operator === "or")
            {
                const left_fn = compile_expression(binary.left);
                const right_fn = compile_expression(binary.right);
                raw = (env) =>
                {
                    const left = left_fn(env);
                    if (is_truthy(left)) return left;
                    return right_fn(env);
                };
            }
            else if (operator === "??")
            {
                const left_fn = compile_expression(binary.left);
                const right_fn = compile_expression(binary.right);
                raw = (env) =>
                {
                    const left = left_fn(env);
                    if (left.type !== RuntimeValueType.Null) return left;
                    return right_fn(env);
                };
            }
            else
            {
                const left_fn = compile_expression(binary.left);
                const right_fn = compile_expression(binary.right);
                const apply_operator = make_binary_operator(operator);
                raw = (env) =>
                {
                    const left = left_fn(env);
                    const right = right_fn(env);
                    return apply_operator(left, right);
                };
            }
            break;
        }
        case NodeType.ChainedComparisonExpression:
        {
            const chain = expr as ChainedComparisonExpression;
            const operand_fns = chain.operands.map(compile_expression);
            const operators = [...chain.operators];

            raw = (env) =>
            {
                let left = operand_fns[0]!(env);

                for (let i = 0; i < operators.length; i++)
                {
                    const right = operand_fns[i + 1]!(env);
                    const operator = operators[i]!;

                    if (left.type !== RuntimeValueType.Number || right.type !== RuntimeValueType.Number)
                    {
                        throw_exception({
                            type:    "Runtime",
                            message: `Operator '${operator}' can only be applied to numbers.`
                        });
                    }

                    const l_val = (left as NumberValue).value;
                    const r_val = (right as NumberValue).value;
                    let matches: boolean;

                    switch (operator)
                    {
                        case "<":
                            matches = l_val < r_val;
                            break;
                        case "<=":
                            matches = l_val <= r_val;
                            break;
                        case ">":
                            matches = l_val > r_val;
                            break;
                        case ">=":
                            matches = l_val >= r_val;
                            break;
                        default:
                            throw_exception({
                                type:    "Runtime",
                                message: `Unknown operator: ${operator}`
                            });
                            return empty_null();
                    }

                    if (!matches)
                    {
                        return {type: RuntimeValueType.Boolean, value: false} as BooleanValue;
                    }

                    left = right;
                }

                return {type: RuntimeValueType.Boolean, value: true} as BooleanValue;
            };
            break;
        }
        case NodeType.UnaryExpression:
        {
            const unary = expr as UnaryExpression;
            const arg_fn = compile_expression(unary.argument);
            if (unary.operator === "not")
            {
                raw = (env) => ({
                    type:  RuntimeValueType.Boolean,
                    value: !is_truthy(arg_fn(env))
                }) as BooleanValue;
            }
            else if (unary.operator === "-")
            {
                raw = (env) => ({
                    type:  RuntimeValueType.Number,
                    value: -((arg_fn(env)) as NumberValue).value
                }) as NumberValue;
            }
            else
            {
                const operator = unary.operator;
                raw = (env) =>
                {
                    arg_fn(env);
                    throw_exception({
                        type:    "Runtime",
                        message: `Unknown unary operator: ${operator}`
                    });
                    return empty_null();
                };
            }
            break;
        }
        case NodeType.ArrayLiteral:
        {
            const element_fns = (expr as ArrayLiteral).elements.map(compile_expression);
            raw = (env) => ({
                type:     RuntimeValueType.Array,
                elements: element_fns.map(fn => fn(env))
            } as ArrayValue);
            break;
        }
        case NodeType.SetLiteral:
        {
            const element_fns = (expr as SetLiteral).elements.map(compile_expression);
            raw = (env) =>
            {
                const elements = element_fns.map(fn => fn(env));
                return {
                    type:     RuntimeValueType.Set,
                    elements: elements.filter((element, index, all) =>
                        all.findIndex(other => is_equal(other, element)) === index
                    )
                } as SetValue;
            };
            break;
        }
        case NodeType.MapLiteral:
        {
            const entries = (expr as MapLiteral).entries.map(entry => ({
                key_fn:   compile_expression(entry.key),
                value_fn: compile_expression(entry.value)
            }));
            raw = (env) =>
            {
                const map_elements: { key: RuntimeValue; value: RuntimeValue }[] = [];
                for (const entry of entries)
                {
                    const key = entry.key_fn(env);
                    const value = entry.value_fn(env);
                    map_elements.push({key, value});
                }
                return {
                    type:     RuntimeValueType.Map,
                    elements: map_elements
                } as MapValue;
            };
            break;
        }
        case NodeType.StructLiteral:
            raw = compile_struct_literal(expr as StructLiteral);
            break;
        case NodeType.CallExpression:
            raw = compile_call_expression(expr as CallExpression);
            break;
        case NodeType.MemberExpression:
            raw = compile_member_expression(expr as MemberExpression);
            break;
        case NodeType.StaticMemberExpression:
            raw = compile_static_member_expression(expr as StaticMemberExpression);
            break;
        case NodeType.IndexExpression:
            raw = compile_index_expression(expr as IndexExpression);
            break;
        case NodeType.AssignmentExpression:
            raw = compile_assignment_expression(expr as AssignmentExpression);
            break;
        case NodeType.ConditionalExpression:
        {
            const conditional = expr as ConditionalExpression;
            const condition_fn = compile_expression(conditional.condition);
            const consequent_fn = compile_expression(conditional.consequent);
            const alternate_fn = compile_expression(conditional.alternate);
            raw = (env) => is_truthy(condition_fn(env))
                ? consequent_fn(env)
                : alternate_fn(env);
            break;
        }
        case NodeType.WhenExpression:
            raw = compile_when_expression(expr as WhenExpression);
            break;
        case NodeType.RangeExpression:
        {
            const range_expr = expr as RangeExpression;
            const start_fn = compile_expression(range_expr.start);
            const end_fn = compile_expression(range_expr.end);
            const step_fn = range_expr.step ? compile_expression(range_expr.step) : null;

            raw = (env) =>
            {
                const range: RangeValue = {
                    type:  RuntimeValueType.Range,
                    start: start_fn(env),
                    end:   end_fn(env)
                };

                if (step_fn)
                {
                    const step = step_fn(env);
                    if (step.type !== RuntimeValueType.Number)
                    {
                        throw_exception({type: "Runtime", message: "Range step must be a number."});
                    }
                    validate_range_step(step as NumberValue, "Range");
                    range.step = {type: RuntimeValueType.Number, value: Math.abs((step as NumberValue).value)};
                }

                return range;
            };
            break;
        }
        default:
        {
            raw = (env) => evaluate(expr, env);
            break;
        }
    }

    const compiled = make_compiled_expression(expr, raw);
    compiled_expression_cache.set(expr, compiled);
    return compiled;
};

const compile_block_statement = (block: BlockStatement): CompiledStatement =>
{
    const body_fns = block.body.map(stmt => compile_statement(stmt));

    return (env: Environment): RuntimeValue =>
    {
        const block_env = new Environment(env);
        let last_result: RuntimeValue = empty_null();

        for (const fn of body_fns)
        {
            const result = fn(block_env);
            if (result.type === RuntimeValueType.Return ||
                result.type === RuntimeValueType.Break ||
                result.type === RuntimeValueType.Continue)
            {
                return result;
            }
            last_result = result;
        }

        return last_result;
    };
};

const compile_variable_declaration = (stmt: VariableDeclaration): CompiledStatement =>
{
    const value_fn = compile_expression(stmt.value);

    return (env: Environment): RuntimeValue =>
    {
        const value = value_fn(env);

        if (stmt.type_annotation)
        {
            validate_runtime_type(value, stmt.type_annotation.names, `variable '${stmt.identifier}'`);
        }

        if (stmt.is_const)
        {
            set_immutable_recursive(value);
        }
        return env.declare(stmt.identifier, value, stmt.is_const, stmt.type_annotation?.names);
    };
};

const compile_function_declaration = (stmt: FunctionDeclaration): CompiledStatement =>
{
    // Warm the body cache so the first call does not pay compilation cost.
    compile_statement(stmt.body);

    return (env: Environment): RuntimeValue =>
    {
        const func: FunctionValue = {
            type:       RuntimeValueType.Function,
            identifier: stmt.identifier,
            parameters: stmt.parameters,
            body:       stmt.body,
            env
        };
        return env.declare(stmt.identifier, func, true);
    };
};

const compile_procedure_declaration = (stmt: ProcedureDeclaration): CompiledStatement =>
{
    compile_statement(stmt.body);

    return (env: Environment): RuntimeValue =>
    {
        const proc: ProcedureValue = {
            type:       RuntimeValueType.Procedure,
            identifier: stmt.identifier,
            parameters: stmt.parameters,
            body:       stmt.body,
            env
        };
        return env.declare(stmt.identifier, proc, true);
    };
};

const compile_method_declaration = (stmt: MethodDeclaration): CompiledStatement =>
{
    compile_statement(stmt.body);

    return (env: Environment): RuntimeValue =>
    {
        const method: FunctionValue = {
            type:       RuntimeValueType.Function,
            identifier: stmt.identifier,
            parameters: stmt.parameters,
            body:       stmt.body,
            env,
            is_method:  true
        };

        const struct_decl = env.lookup(stmt.struct_name) as StructValue;
        if (struct_decl && struct_decl.type === RuntimeValueType.Struct && struct_decl.is_declaration)
        {
            struct_decl.methods.set(stmt.identifier, method);
        }

        return empty_null();
    };
};

const compile_struct_declaration = (stmt: StructDeclaration): CompiledStatement =>
{
    return (env: Environment): RuntimeValue =>
    {
        structs.set(stmt.identifier, stmt.fields);

        const struct_val: StructValue = {
            type:           RuntimeValueType.Struct,
            identifier:     stmt.identifier,
            properties:     new Map<string, RuntimeValue>(),
            methods:        new Map<string, FunctionValue>(),
            fields:         stmt.fields,
            is_declaration: true
        };

        env.declare(stmt.identifier, struct_val, true);
        return empty_null();
    };
};

const compile_if_statement = (stmt: IfStatement): CompiledStatement =>
{
    const condition_fn = compile_expression(stmt.condition);
    const consequent_fn = compile_statement(stmt.consequent);
    const alternate_fn = stmt.alternate ? compile_statement(stmt.alternate) : null;

    return (env: Environment): RuntimeValue =>
    {
        if (is_truthy(condition_fn(env)))
        {
            return consequent_fn(env);
        }
        if (alternate_fn)
        {
            return alternate_fn(env);
        }
        return empty_null();
    };
};

const compile_when_statement = (stmt: WhenStatement): CompiledStatement =>
{
    const subject_fn = compile_expression(stmt.expression);
    const declaration_fns = (stmt.declarations ?? []).map(decl => compile_statement(decl));
    const cases = stmt.cases.map(case_ => ({
        is_else:  case_.value === "else",
        value_fn: case_.value === "else" ? null : compile_expression(case_.value),
        body_fn:  compile_statement(case_.body)
    }));

    return (env: Environment): RuntimeValue =>
    {
        const val = subject_fn(env);
        const when_env = new Environment(env);

        for (const declaration_fn of declaration_fns)
        {
            declaration_fn(when_env);
        }

        for (const case_ of cases)
        {
            if (case_.is_else)
            {
                return case_.body_fn(when_env);
            }

            const case_value = case_.value_fn!(when_env);
            const matches = case_value.type === RuntimeValueType.Boolean && val.type !== RuntimeValueType.Boolean
                ? is_truthy(case_value)
                : is_equal(val, case_value);

            if (matches)
            {
                return case_.body_fn(when_env);
            }
        }

        return empty_null();
    };
};

const compile_for_statement = (stmt: ForStatement): CompiledStatement =>
{
    const iterable_fn = compile_expression(stmt.iterable);
    const body_fn = compile_statement(stmt.body);

    return (env: Environment): RuntimeValue =>
    {
        let last_result: RuntimeValue = empty_null();
        const loop_env = new Environment(env);
        const iterable = iterable_fn(env);

        if (iterable.type === RuntimeValueType.Range)
        {
            const {start, end, step, epsilon} = get_range_iteration(iterable as RangeValue);

            for (let i = start; step > 0 ? i <= end + epsilon : i >= end - epsilon; i += step)
            {
                loop_env.assign_or_declare(stmt.identifier, {type: RuntimeValueType.Number, value: i});
                const result = body_fn(loop_env);
                if (result.type === RuntimeValueType.Return) return result;
                if (result.type === RuntimeValueType.Break) break;
                if (result.type === RuntimeValueType.Continue) continue;
                last_result = result;
            }
        }
        else if (iterable.type === RuntimeValueType.Array)
        {
            const elements = (iterable as ArrayValue).elements;
            for (const el of elements)
            {
                loop_env.assign_or_declare(stmt.identifier, el);
                if (stmt.index_identifier)
                    loop_env.assign_or_declare(stmt.index_identifier, {
                        type:  RuntimeValueType.Number,
                        value: elements.indexOf(el)
                    });
                const result = body_fn(loop_env);
                if (result.type === RuntimeValueType.Return) return result;
                if (result.type === RuntimeValueType.Break) break;
                if (result.type === RuntimeValueType.Continue) continue;
                last_result = result;
            }
        }
        else if (iterable.type === RuntimeValueType.Set)
        {
            const elements = (iterable as SetValue).elements;
            for (const el of elements)
            {
                loop_env.assign_or_declare(stmt.identifier, el);
                if (stmt.index_identifier)
                    loop_env.assign_or_declare(stmt.index_identifier, {
                        type:  RuntimeValueType.Number,
                        value: elements.indexOf(el)
                    });
                const result = body_fn(loop_env);
                if (result.type === RuntimeValueType.Return) return result;
                if (result.type === RuntimeValueType.Break) break;
                if (result.type === RuntimeValueType.Continue) continue;
                last_result = result;
            }
        }
        else if (iterable.type === RuntimeValueType.String)
        {
            const characters = (iterable as StringValue).value;
            for (let i = 0; i < characters.length; i++)
            {
                loop_env.assign_or_declare(stmt.identifier, {
                    type:  RuntimeValueType.String,
                    value: characters[i]!
                });
                if (stmt.index_identifier)
                    loop_env.assign_or_declare(stmt.index_identifier, {
                        type:  RuntimeValueType.Number,
                        value: i
                    });
                const result = body_fn(loop_env);
                if (result.type === RuntimeValueType.Return) return result;
                if (result.type === RuntimeValueType.Break) break;
                if (result.type === RuntimeValueType.Continue) continue;
                last_result = result;
            }
        }
        else if (iterable.type === RuntimeValueType.Struct)
        {
            const struct = iterable as StructValue;
            for (const [key, value] of struct.properties.entries())
            {
                const pair: ArrayValue = {
                    type:     RuntimeValueType.Array,
                    elements: [
                        {type: RuntimeValueType.String, value: key},
                        value
                    ]
                };
                loop_env.assign_or_declare(stmt.identifier, pair);
                const result = body_fn(loop_env);
                if (result.type === RuntimeValueType.Return) return result;
                if (result.type === RuntimeValueType.Break) break;
                if (result.type === RuntimeValueType.Continue) continue;
                last_result = result;
            }
        }
        else if (iterable.type === RuntimeValueType.Map)
        {
            const map = iterable as MapValue;
            for (const el of map.elements)
            {
                const pair: ArrayValue = {
                    type:     RuntimeValueType.Array,
                    elements: [el.key, el.value]
                };
                loop_env.assign_or_declare(stmt.identifier, pair);
                const result = body_fn(loop_env);
                if (result.type === RuntimeValueType.Return) return result;
                if (result.type === RuntimeValueType.Break) break;
                if (result.type === RuntimeValueType.Continue) continue;
                last_result = result;
            }
        }
        else
        {
            throw_exception({
                type:    "Runtime",
                message: `Cannot iterate over type '${iterable.type}'. Expected Array, Set, Map, Struct, String, or Range.`
            });
        }

        return last_result;
    };
};

const compile_while_statement = (stmt: WhileStatement): CompiledStatement =>
{
    const condition_fn = compile_expression(stmt.condition);
    const body_fn = compile_statement(stmt.body);

    return (env: Environment): RuntimeValue =>
    {
        let last_result: RuntimeValue = empty_null();

        while (true)
        {
            if (!is_truthy(condition_fn(env))) break;

            const result = body_fn(env);
            if (result.type === RuntimeValueType.Return) return result;
            if (result.type === RuntimeValueType.Break) break;
            if (result.type === RuntimeValueType.Continue) continue;
            last_result = result;
        }

        return last_result;
    };
};

const compile_return_statement = (stmt: ReturnStatement): CompiledStatement =>
{
    const value_fn = compile_expression(stmt.value);

    return (env: Environment): RuntimeValue =>
    {
        return {
            type:  RuntimeValueType.Return,
            value: value_fn(env)
        } as ReturnValue;
    };
};

const compile_try_statement = (stmt: TryStatement): CompiledStatement =>
{
    const body_fn = compile_statement(stmt.body);
    const catch_fn = compile_statement(stmt.catch_body);

    return (env: Environment): RuntimeValue =>
    {
        try
        {
            return body_fn(env);
        }
        catch (e)
        {
            if (e instanceof FleurError)
            {
                const catch_env = new Environment(env);
                catch_env.declare(stmt.catch_param, e.value, false);
                return catch_fn(catch_env);
            }
            throw e;
        }
    };
};

const compile_statement = (stmt: Statement): CompiledStatement =>
{
    const cached = compiled_statement_cache.get(stmt);
    if (cached) return cached;

    let raw: CompiledStatement;

    switch (stmt.type)
    {
        case NodeType.VariableDeclaration:
            raw = compile_variable_declaration(stmt as VariableDeclaration);
            break;
        case NodeType.FunctionDeclaration:
            raw = compile_function_declaration(stmt as FunctionDeclaration);
            break;
        case NodeType.ProcedureDeclaration:
            raw = compile_procedure_declaration(stmt as ProcedureDeclaration);
            break;
        case NodeType.MethodDeclaration:
            raw = compile_method_declaration(stmt as MethodDeclaration);
            break;
        case NodeType.StructDeclaration:
            raw = compile_struct_declaration(stmt as StructDeclaration);
            break;
        case NodeType.TypeAliasDeclaration:
            raw = () => empty_null();
            break;
        case NodeType.IfStatement:
            raw = compile_if_statement(stmt as IfStatement);
            break;
        case NodeType.WhenStatement:
            raw = compile_when_statement(stmt as WhenStatement);
            break;
        case NodeType.ForStatement:
            raw = compile_for_statement(stmt as ForStatement);
            break;
        case NodeType.WhileStatement:
            raw = compile_while_statement(stmt as WhileStatement);
            break;
        case NodeType.ReturnStatement:
            raw = compile_return_statement(stmt as ReturnStatement);
            break;
        case NodeType.TryStatement:
            raw = compile_try_statement(stmt as TryStatement);
            break;
        case NodeType.ImportStatement:
            raw = (env) => execute_import_statement(stmt as ImportStatement, env);
            break;
        case NodeType.BreakStatement:
            raw = () => ({type: RuntimeValueType.Break});
            break;
        case NodeType.ContinueStatement:
            raw = () => ({type: RuntimeValueType.Continue});
            break;
        case NodeType.BlockStatement:
            raw = compile_block_statement(stmt as BlockStatement);
            break;
        case NodeType.ExpressionStatement:
        {
            const expression_fn = compile_expression((stmt as ExpressionStatement).expression);
            raw = (env) => expression_fn(env);
            break;
        }
        default:
            raw = (env) => execute(stmt, env);
            break;
    }

    const compiled = make_compiled_statement(stmt, raw);
    compiled_statement_cache.set(stmt, compiled);
    return compiled;
};

export const execute_compiled_statement = (stmt: Statement, env: Environment): RuntimeValue =>
{
    return compile_statement(stmt)(env);
};

const compile_program = (ast: Program): CompiledProgram =>
{
    const cached = compiled_program_cache.get(ast);
    if (cached) return cached;

    const struct_fns: CompiledStatement[] = [];
    const callable_fns: CompiledStatement[] = [];
    const other_fns: CompiledStatement[] = [];

    for (const stmt of ast.body)
    {
        if (stmt.type === NodeType.StructDeclaration)
        {
            struct_fns.push(compile_statement(stmt));
        }
        else if (stmt.type === NodeType.FunctionDeclaration ||
            stmt.type === NodeType.ProcedureDeclaration ||
            stmt.type === NodeType.MethodDeclaration)
        {
            callable_fns.push(compile_statement(stmt));
        }
        else
        {
            other_fns.push(compile_statement(stmt));
        }
    }

    const compiled: CompiledProgram = (env: Environment): RuntimeValue =>
    {
        for (const fn of struct_fns)
        {
            fn(env);
        }

        for (const fn of callable_fns)
        {
            fn(env);
        }

        let last_result: RuntimeValue = empty_null();
        for (const fn of other_fns)
        {
            last_result = fn(env);
        }
        return last_result;
    };

    compiled_program_cache.set(ast, compiled);
    return compiled;
};
