import {
    type ArrayLiteral,
    type AssignmentExpression,
    type BinaryExpression,
    type BlockStatement,
    type BooleanLiteral,
    type BreakStatement,
    type CallExpression,
    type ChainedComparisonExpression,
    type ConditionalExpression,
    type ContinueStatement,
    type Expression,
    type ExpressionStatement,
    type ForStatement,
    type FunctionDeclaration,
    type Identifier,
    type IfStatement,
    type ImportStatement,
    type IndexExpression,
    type MapEntry,
    type MapLiteral,
    type MemberExpression,
    type MethodDeclaration,
    type Node,
    NodeType,
    type NullLiteral,
    type NumericLiteral,
    type Parameter,
    type ProcedureDeclaration,
    type Program,
    type RangeExpression,
    type ReturnStatement,
    type SetLiteral,
    type Statement,
    type StaticMemberExpression,
    type StringLiteral,
    type StructDeclaration,
    type StructField,
    type StructLiteral,
    type StructProperty,
    type Token,
    TokenKind,
    type TryStatement,
    type TypeAliasDeclaration,
    type TypeAnnotation,
    type UnaryExpression,
    type VariableDeclaration,
    type WhenCase,
    type WhenExpression,
    type WhenExpressionCase,
    type WhenStatement,
    type WhileStatement
} from "@types";
import {resolve_alias_path, throw_exception} from "@utils";
import {format_token_suggestions, is_similar_token, suggest_tokens, token_lexeme} from "./suggestions";
import {tokenize} from "./lexer";
import * as node_fs from "node:fs";
import * as node_path from "node:path";

export type ParserOptions = {
    base_dir?: string;
    aliases?: Record<string, string>;
    alias_root?: string;
    file_path?: string;
    type_aliases?: Map<string, string[]>;
};

// Parsed modules only expose their public type aliases, so a module is parsed
// at most once even when several files import it.
const module_type_alias_cache = new Map<string, Record<string, string[]>>();
const module_type_alias_in_progress = new Set<string>();

export class Parser
{
    private readonly tokens: Token<any>[];
    private pos: number = 0;
    private limit: number = Number.POSITIVE_INFINITY;

    private static global_lambda_counter = 0;

    private block_stack: Statement[][] = [];
    private top_level_hoists: Statement[] = [];

    private readonly base_dir: string;
    private readonly aliases: Record<string, string>;
    private readonly alias_root: string;
    private readonly file_path?: string;
    private readonly alias_definitions: Map<string, string[]>;

    constructor(tokens: Token<any>[], options: ParserOptions = {})
    {
        this.tokens = tokens;
        this.base_dir = options.base_dir ?? process.cwd();
        this.aliases = options.aliases ?? {};
        this.alias_root = options.alias_root ?? this.base_dir;
        this.file_path = options.file_path;
        this.alias_definitions = options.type_aliases ?? new Map();
    }

    private peek(): Token<any>
    {
        if (this.pos >= this.limit)
        {
            const boundary = this.tokens[Math.min(this.limit, this.tokens.length - 1)];
            return {
                kind:   TokenKind.EOF,
                value:  null,
                line:   boundary?.line ?? 0,
                column: boundary?.column ?? 0,
                offset: boundary?.offset ?? 0
            };
        }
        return this.tokens[this.pos]!;
    }

    private eat(): Token<any>
    {
        return this.tokens[this.pos++]!;
    }

    private match(kind: TokenKind): boolean
    {
        if (this.peek().kind === kind)
        {
            this.eat();
            return true;
        }
        return false;
    }

    private expect(kind: TokenKind, message: string): Token<any>
    {
        const token = this.peek();
        if (token.kind === kind)
        {
            return this.eat();
        }
        const expected_lexeme = token_lexeme(kind);
        let suggestion = "";

        if (expected_lexeme && is_similar_token(token.value, expected_lexeme))
        {
            suggestion = ` Did you mean '${expected_lexeme}' instead of '${token.value}'?`;
        }
        else
        {
            const previous = this.tokens[this.pos - 1];
            if (previous?.kind === TokenKind.IDENTIFIER && previous.line === token.line)
            {
                const [candidate] = suggest_tokens(previous.value, 1);
                if (candidate)
                {
                    suggestion = ` Did you mean '${candidate}' instead of '${previous.value}'?`;
                }
            }
        }

        return throw_exception({
            type:    'Parser',
            message: `${message}. Got ${this.describe_token(token)} at line ${token.line}, column ${token.column}.${suggestion}`,
            line:    token.line,
            column:  token.column
        });
    }

    private describe_token(token: Token<any>): string
    {
        if (token.kind === TokenKind.EOF)
        {
            return "end of file";
        }
        return `'${token.value}'`;
    }

    private loc(token: Token<any>): { line: number; column: number }
    {
        return {line: token.line, column: token.column};
    }

    public parse(): Program
    {
        const body: Statement[] = [];
        const startToken = this.peek();
        this.top_level_hoists = [];

        if (this.file_path) module_type_alias_in_progress.add(this.file_path);
        try
        {
            this.prescan_type_aliases_and_imports();
        }
        finally
        {
            if (this.file_path) module_type_alias_in_progress.delete(this.file_path);
        }

        while (this.peek().kind !== TokenKind.EOF)
        {
            body.push(this.parse_statement());
        }
        return {
            type: NodeType.Program,
            ...this.loc(startToken),
            body: [...this.top_level_hoists, ...body]
        };
    }

    // ── Type Aliases ─────────────────────────────────────────────────

    private type_alias_start_index(index: number): number | null
    {
        let cursor = index;
        if (this.tokens[cursor]?.kind === TokenKind.K_PUB) cursor++;

        const type_token = this.tokens[cursor];
        const name_token = this.tokens[cursor + 1];
        const assign_token = this.tokens[cursor + 2];

        if (type_token?.kind === TokenKind.IDENTIFIER && type_token.value === "type" &&
            name_token?.kind === TokenKind.IDENTIFIER &&
            assign_token?.kind === TokenKind.ASSIGN)
        {
            return cursor;
        }
        return null;
    }

    private is_type_alias_declaration(): boolean
    {
        return this.type_alias_start_index(this.pos) !== null;
    }

    private register_alias(name: string, names: string[]): void
    {
        this.alias_definitions.set(name, names);
    }

    private expand_type_names(names: string[], token?: Token<any>): string[]
    {
        const expanded: string[] = [];
        const seen = new Set<string>();
        const resolving = new Set<string>();

        const visit = (name: string): void =>
        {
            const definition = this.alias_definitions.get(name);
            if (definition === undefined)
            {
                if (!seen.has(name))
                {
                    seen.add(name);
                    expanded.push(name);
                }
                return;
            }

            if (resolving.has(name))
            {
                return throw_exception({
                    type:    "Parser",
                    message: `Circular type alias '${name}'.`,
                    line:    token?.line,
                    column:  token?.column
                });
            }

            resolving.add(name);
            for (const part of definition)
            {
                visit(part);
            }
            resolving.delete(name);
        };

        for (const name of names)
        {
            visit(name);
        }
        return expanded;
    }

    private resolve_module_path(source: string): string
    {
        return resolve_alias_path(source, {
            base_dir:   this.base_dir,
            aliases:    this.aliases,
            alias_root: this.alias_root
        });
    }

    private load_module_type_aliases(source: string): Record<string, string[]>
    {
        const target_path = this.resolve_module_path(source);
        const cached = module_type_alias_cache.get(target_path);
        if (cached) return cached;

        // A cycle while loading aliases must not recurse forever. The runtime
        // module cache reports the real error, so an empty set is fine here.
        if (module_type_alias_in_progress.has(target_path)) return {};

        module_type_alias_in_progress.add(target_path);
        module_type_alias_cache.set(target_path, {});

        try
        {
            if (!node_fs.existsSync(target_path)) return {};

            const code = node_fs.readFileSync(target_path, "utf-8");
            const parser = new Parser(tokenize(code), {
                base_dir:   node_path.dirname(target_path),
                aliases:    this.aliases,
                alias_root: this.alias_root,
                file_path:  target_path
            });
            const ast = parser.parse();

            const aliases: Record<string, string[]> = {};
            for (const stmt of ast.body)
            {
                if (stmt.type === NodeType.TypeAliasDeclaration && stmt.is_pub)
                {
                    aliases[stmt.identifier] = stmt.value.names;
                }
            }

            module_type_alias_cache.set(target_path, aliases);
            return aliases;
        }
        catch
        {
            // Let the runtime parse the module again and report any real error
            // with the correct source file attached.
            return {};
        }
        finally
        {
            module_type_alias_in_progress.delete(target_path);
        }
    }

    private register_imported_aliases(specifiers: string[], source: string): void
    {
        const exported = this.load_module_type_aliases(source);
        for (const name of specifiers)
        {
            const names = exported[name];
            if (names)
            {
                this.register_alias(name, names);
            }
        }
    }

    private prescan_import(index: number): number
    {
        let cursor = index + 1;
        if (this.tokens[cursor]?.kind !== TokenKind.LBRACKET) return index;
        cursor++;

        const specifiers: string[] = [];
        while (this.tokens[cursor] && this.tokens[cursor]!.kind !== TokenKind.RBRACKET)
        {
            if (this.tokens[cursor]!.kind === TokenKind.IDENTIFIER)
            {
                specifiers.push(this.tokens[cursor]!.value);
            }
            cursor++;
        }

        if (this.tokens[cursor]?.kind !== TokenKind.RBRACKET) return index;
        cursor++;
        if (this.tokens[cursor]?.kind !== TokenKind.K_IN) return index;
        cursor++;
        if (this.tokens[cursor]?.kind !== TokenKind.STRING) return index;

        const source = this.tokens[cursor]!.value.slice(1, -1);
        this.register_imported_aliases(specifiers, source);
        cursor++;

        return this.tokens[cursor]?.kind === TokenKind.SEMICOLON ? cursor : cursor - 1;
    }

    private prescan_type_aliases_and_imports(): void
    {
        let depth = 0;
        for (let i = 0; i < this.tokens.length; i++)
        {
            const token = this.tokens[i]!;

            if (token.kind === TokenKind.LBRACE)
            {
                depth++;
                continue;
            }
            if (token.kind === TokenKind.RBRACE)
            {
                if (depth > 0) depth--;
                continue;
            }
            if (depth !== 0) continue;

            if (token.kind === TokenKind.K_IMPORT)
            {
                i = this.prescan_import(i);
                continue;
            }

            const type_index = this.type_alias_start_index(i);
            if (type_index === null) continue;

            const name = this.tokens[type_index + 1]!.value;
            const names: string[] = [];
            let cursor = type_index + 3;

            while (this.tokens[cursor]?.kind === TokenKind.IDENTIFIER)
            {
                names.push(this.tokens[cursor]!.value);
                cursor++;
                if (this.tokens[cursor]?.kind !== TokenKind.OR) break;
                cursor++;
            }

            if (names.length > 0)
            {
                this.register_alias(name, names);
            }
            if (this.tokens[cursor]?.kind === TokenKind.SEMICOLON) cursor++;
            i = cursor - 1;
        }
    }

    // ── Statements ───────────────────────────────────────────────────

    private parse_statement(): Statement
    {
        // pub priority
        if (this.peek().kind === TokenKind.K_PUB)
        {
            const next = this.tokens[this.pos + 1]?.kind;
            if (this.is_type_alias_declaration()) return this.parse_type_alias_declaration();
            if (next === TokenKind.K_VAR || next === TokenKind.K_CONST) return this.parse_variable_declaration();
            if (next === TokenKind.K_FUNC) return this.parse_function_declaration();
            if (next === TokenKind.K_PROC) return this.parse_procedure_declaration();
            if (next === TokenKind.K_STRUCT) return this.parse_struct_declaration();
        }

        switch (this.peek().kind)
        {
            case TokenKind.K_VAR:
            case TokenKind.K_CONST:
                return this.parse_variable_declaration();
            case TokenKind.K_FUNC:
                if (this.tokens[this.pos + 1]?.kind === TokenKind.LPAREN)
                {
                    return this.parse_expression_statement();
                }
                return this.parse_function_declaration();

            case TokenKind.K_PROC:
                if (this.tokens[this.pos + 1]?.kind === TokenKind.LPAREN)
                {
                    return this.parse_expression_statement();
                }
                return this.parse_procedure_declaration();
            case TokenKind.K_STRUCT:
                return this.parse_struct_declaration();
            case TokenKind.K_IF:
                return this.parse_if_statement();
            case TokenKind.K_WHEN:
                return this.parse_when_statement();
            case TokenKind.K_FOR:
                return this.parse_for_statement();
            case TokenKind.K_WHILE:
                return this.parse_while_statement();
            case TokenKind.K_RETURN:
                return this.parse_return_statement();
            case TokenKind.K_TRY:
                return this.parse_try_statement();
            case TokenKind.K_IMPORT:
                return this.parse_import_statement();
            case TokenKind.K_BREAK:
                return this.parse_break_statement();
            case TokenKind.K_CONTINUE:
                return this.parse_continue_statement();
            case TokenKind.LBRACE:
                return this.parse_block_statement();
            case TokenKind.IDENTIFIER:
                if (this.is_type_alias_declaration())
                {
                    return this.parse_type_alias_declaration();
                }
                if (this.pos + 1 < this.tokens.length && this.tokens[this.pos + 1]?.kind === TokenKind.DOUBLE_COLON)
                {
                    let offset = 2; // skip IDENTIFIER and ::
                    if (this.tokens[this.pos + offset]?.kind === TokenKind.IDENTIFIER)
                    {
                        offset++; // skip method name
                        if (this.tokens[this.pos + offset]?.kind === TokenKind.LPAREN)
                        {
                            // find matching RPAREN
                            let parenCount = 0;
                            while (this.pos + offset < this.tokens.length)
                            {
                                if (this.tokens[this.pos + offset]?.kind === TokenKind.LPAREN) parenCount++;
                                if (this.tokens[this.pos + offset]?.kind === TokenKind.RPAREN) parenCount--;
                                offset++;
                                if (parenCount === 0) break;
                            }
                            // Skip optional return type annotation: `: TypeName`
                            if (this.tokens[this.pos + offset]?.kind === TokenKind.COLON)
                            {
                                offset++; // skip ':'
                                if (this.tokens[this.pos + offset]?.kind === TokenKind.IDENTIFIER)
                                {
                                    offset++; // skip type name
                                }
                            }
                            if ([TokenKind.LBRACE, TokenKind.FAT_ARROW].includes(this.tokens[this.pos + offset]?.kind!))
                            {
                                return this.parse_method_declaration();
                            }
                        }
                    }
                }
                return this.parse_expression_statement();
            default:
                return this.parse_expression_statement();
        }
    }

    private parse_variable_declaration(): VariableDeclaration
    {
        const startToken = this.peek();
        const is_pub = this.match(TokenKind.K_PUB);
        const is_const = this.eat().kind === TokenKind.K_CONST;
        const var_or_const = is_const ? 'constant' : 'variable';
        const identifier = this.expect(TokenKind.IDENTIFIER, `Expected identifier after ${var_or_const} keyword`).value;

        let type_annotation: TypeAnnotation | undefined;
        if (this.peek().kind === TokenKind.COLON)
        {
            type_annotation = this.parse_type_annotation();
        }

        this.expect(TokenKind.ASSIGN, `Expected '=' after identifier in ${var_or_const} declaration`);
        const value = this.parse_expression();
        this.expect(TokenKind.SEMICOLON, `Expected ';' after ${var_or_const} declaration`);

        return {
            type: NodeType.VariableDeclaration,
            ...this.loc(startToken),
            identifier,
            value,
            is_const,
            is_pub,
            type_annotation
        };
    }

    private has_return_statement(node: Node): boolean
    {
        if (node.type === NodeType.ReturnStatement)
        {
            return true;
        }
        if (node.type === NodeType.BlockStatement)
        {
            return (node as BlockStatement).body.some(stmt => this.has_return_statement(stmt));
        }
        if (node.type === NodeType.IfStatement)
        {
            const ifStmt = node as IfStatement;
            return this.has_return_statement(ifStmt.consequent) || (ifStmt.alternate ? this.has_return_statement(ifStmt.alternate) : false);
        }
        if (node.type === NodeType.WhenStatement)
        {
            return (node as WhenStatement).cases.some(c => this.has_return_statement(c.body));
        }
        if (node.type === NodeType.ForStatement)
        {
            return this.has_return_statement((node as ForStatement).body);
        }
        if (node.type === NodeType.WhileStatement)
        {
            return this.has_return_statement((node as WhileStatement).body);
        }
        return false;
    }

    private parse_function_declaration(): FunctionDeclaration
    {
        const startToken = this.peek();
        const is_pub = this.match(TokenKind.K_PUB);
        this.eat(); // func
        const identifier = this.expect(TokenKind.IDENTIFIER, "Expected function name").value;
        this.expect(TokenKind.LPAREN, "Expected '(' after function name");
        const parameters = this.parse_parameters();
        this.expect(TokenKind.RPAREN, "Expected ')' after parameters");
        let return_type: TypeAnnotation | undefined;
        if (this.peek().kind === TokenKind.COLON)
        {
            return_type = this.parse_type_annotation();
        }
        let body: BlockStatement;
        if (this.peek().kind === TokenKind.LBRACE)
        {
            body = this.parse_block_statement();
        }
        else
        {
            const local_hoists: Statement[] = [];
            this.block_stack.push(local_hoists);

            const stmt = this.parse_statement();

            this.block_stack.pop();

            body = {
                type:   NodeType.BlockStatement,
                line:   stmt.line,
                column: stmt.column,
                body:   [...local_hoists, stmt]
            };
        }
        if (!this.has_return_statement(body))
        {
            throw_exception({
                type:    "SyntaxError",
                message: `Function '${identifier}' must have a return statement.`,
                line:    startToken.line,
                column:  startToken.column
            });
        }
        return {
            type: NodeType.FunctionDeclaration,
            ...this.loc(startToken),
            identifier,
            parameters,
            body,
            is_pub,
            return_type
        };
    }

    private parse_procedure_declaration(): ProcedureDeclaration
    {
        const startToken = this.peek();
        const is_pub = this.match(TokenKind.K_PUB);
        this.eat(); // proc
        const identifier = this.expect(TokenKind.IDENTIFIER, "Expected procedure name").value;
        this.expect(TokenKind.LPAREN, "Expected '(' after procedure name");
        const parameters = this.parse_parameters();
        this.expect(TokenKind.RPAREN, "Expected ')' after parameters");

        let body: BlockStatement;
        if (this.peek().kind === TokenKind.LBRACE)
        {
            body = this.parse_block_statement();
        }
        else
        {
            const stmt = this.parse_statement();
            body = {
                type:   NodeType.BlockStatement,
                line:   stmt.line,
                column: stmt.column,
                body:   [stmt]
            };
        }

        if (this.has_return_statement(body))
        {
            throw_exception({
                type:    "SyntaxError",
                message: `Procedure '${identifier}' cannot have a return statement.`,
                line:    startToken.line,
                column:  startToken.column
            });
        }

        return {
            type: NodeType.ProcedureDeclaration,
            ...this.loc(startToken),
            identifier,
            parameters,
            body,
            is_pub
        };
    }

    private parse_method_declaration(): MethodDeclaration
    {
        const startToken = this.peek();
        const struct_name = this.expect(TokenKind.IDENTIFIER, "Expected struct name").value;
        this.expect(TokenKind.DOUBLE_COLON, "Expected '::' after struct name");
        const identifier = this.expect(TokenKind.IDENTIFIER, "Expected method name").value;
        this.expect(TokenKind.LPAREN, "Expected '(' after method name");
        const parameters = this.parse_parameters();
        this.expect(TokenKind.RPAREN, "Expected ')' after parameters");

        let return_type: TypeAnnotation | undefined;
        if (this.peek().kind === TokenKind.COLON)
        {
            return_type = this.parse_type_annotation();
        }

        let body = this.parse_block_statement();

        return {
            type: NodeType.MethodDeclaration,
            ...this.loc(startToken),
            struct_name,
            identifier,
            parameters,
            body,
            return_type
        };
    }

    private parse_struct_declaration(): StructDeclaration
    {
        const startToken = this.peek();
        const is_pub = this.match(TokenKind.K_PUB);
        this.eat(); // struct
        const identifier = this.expect(TokenKind.IDENTIFIER, "Expected struct name").value;
        this.expect(TokenKind.LBRACE, "Expected '{' after struct name");

        const fields: StructField[] = [];
        if (this.peek().kind !== TokenKind.RBRACE)
        {
            do
            {
                const name = this.expect(TokenKind.IDENTIFIER, "Expected field name").value;
                let type_annotation: TypeAnnotation | undefined;
                if (this.peek().kind === TokenKind.COLON)
                {
                    type_annotation = this.parse_type_annotation();
                }
                fields.push({name, type_annotation});
            } while (this.match(TokenKind.COMMA));
        }
        this.expect(TokenKind.RBRACE, "Expected '}' after fields");

        return {
            type: NodeType.StructDeclaration,
            ...this.loc(startToken),
            identifier,
            fields,
            is_pub
        };
    }

    private parse_type_alias_declaration(): TypeAliasDeclaration
    {
        const startToken = this.peek();
        const is_pub = this.match(TokenKind.K_PUB);
        this.eat(); // type
        const identifier = this.expect(TokenKind.IDENTIFIER, "Expected type alias name").value;
        this.expect(TokenKind.ASSIGN, "Expected '=' after type alias name");

        const names = this.parse_type_names("Expected type name in type alias");
        this.expect(TokenKind.SEMICOLON, "Expected ';' after type alias declaration");

        this.register_alias(identifier, names);

        return {
            type: NodeType.TypeAliasDeclaration,
            ...this.loc(startToken),
            identifier,
            value: {
                type: NodeType.TypeAnnotation,
                ...this.loc(startToken),
                names: this.expand_type_names(names, startToken)
            },
            is_pub
        };
    }

    private parse_if_statement(): IfStatement
    {
        const startToken = this.peek();
        this.eat(); // if
        const condition = this.parse_expression(false);

        let consequent: BlockStatement;
        if (this.peek().kind === TokenKind.LBRACE)
        {
            consequent = this.parse_block_statement();
        }
        else
        {
            const stmt = this.parse_statement();
            consequent = {
                type:   NodeType.BlockStatement,
                line:   stmt.line,
                column: stmt.column,
                body:   [stmt]
            };
        }

        let alternate: BlockStatement | IfStatement | undefined;
        if (this.match(TokenKind.K_ELSE))
        {
            if (this.peek().kind === TokenKind.K_IF)
            {
                alternate = this.parse_if_statement();
            }
            else if (this.peek().kind === TokenKind.LBRACE)
            {
                alternate = this.parse_block_statement();
            }
            else
            {
                const stmt = this.parse_statement();
                alternate = {
                    type:   NodeType.BlockStatement,
                    line:   stmt.line,
                    column: stmt.column,
                    body:   [stmt]
                };
            }
        }

        return {
            type: NodeType.IfStatement,
            ...this.loc(startToken),
            condition,
            consequent,
            alternate
        };
    }

    private parse_when_statement(): WhenStatement
    {
        const startToken = this.peek();
        this.eat(); // when
        const expression = this.parse_expression(false);
        this.expect(TokenKind.LBRACE, "Expected '{' after when expression");

        const declarations = this.parse_when_declarations();
        const cases: WhenCase[] = [];

        while (this.peek().kind !== TokenKind.RBRACE && this.peek().kind !== TokenKind.EOF)
        {
            this.reject_late_when_declaration();
            const values = this.parse_when_case_values();

            this.expect(TokenKind.FAT_ARROW, "Expected '=>' in when case");

            let body: BlockStatement;

            if (this.peek().kind === TokenKind.LBRACE)
            {
                body = this.parse_block_statement();
            }
            else
            {
                const stmt = this.parse_statement();

                body = {
                    type:   NodeType.BlockStatement,
                    line:   stmt.line,
                    column: stmt.column,
                    body:   [stmt]
                };
            }

            if (values === "else")
            {
                cases.push({value: "else", body});
            }
            else
            {
                for (const value of values)
                {
                    cases.push({value, body});
                }
            }
        }

        this.expect(TokenKind.RBRACE, "Expected '}' after when cases");

        return {
            type: NodeType.WhenStatement,
            ...this.loc(startToken),
            expression,
            declarations,
            cases
        };
    }

    private parse_when_expression(): WhenExpression
    {
        const startToken = this.expect(TokenKind.K_WHEN, "Expected 'when'");
        const expression = this.parse_expression(false);
        this.expect(TokenKind.LBRACE, "Expected '{' after when expression");

        const declarations = this.parse_when_declarations();
        const cases: WhenExpressionCase[] = [];

        while (this.peek().kind !== TokenKind.RBRACE && this.peek().kind !== TokenKind.EOF)
        {
            this.reject_late_when_declaration();
            const values = this.parse_when_case_values();

            this.expect(TokenKind.FAT_ARROW, "Expected '=>' in when case");

            const body = this.parse_expression();
            this.expect(TokenKind.SEMICOLON, "Expected ';' after when case");

            if (values === "else")
            {
                cases.push({value: "else", body});
            }
            else
            {
                for (const value of values)
                {
                    cases.push({value, body});
                }
            }
        }

        this.expect(TokenKind.RBRACE, "Expected '}' after when cases");

        return {
            type: NodeType.WhenExpression,
            ...this.loc(startToken),
            expression,
            declarations,
            cases
        };
    }

    private parse_when_declarations(): VariableDeclaration[]
    {
        const declarations: VariableDeclaration[] = [];

        while (this.peek().kind === TokenKind.K_VAR || this.peek().kind === TokenKind.K_CONST)
        {
            declarations.push(this.parse_variable_declaration());
        }

        return declarations;
    }

    private reject_late_when_declaration()
    {
        const token = this.peek();
        if (token.kind !== TokenKind.K_VAR && token.kind !== TokenKind.K_CONST) return;

        throw_exception({
            type:    "SyntaxError",
            message: "Variable declarations in a when must appear before the first case.",
            line:    token.line,
            column:  token.column
        });
    }

    private parse_when_case_values(): Expression[] | "else"
    {
        if (this.match(TokenKind.K_ELSE))
        {
            return "else";
        }

        const values: Expression[] = [this.parse_expression()];

        while (this.match(TokenKind.COMMA))
        {
            values.push(this.parse_expression());
        }

        return values;
    }

    private parse_for_statement(): ForStatement
    {
        const startToken = this.peek();
        this.eat(); // for
        const identifier = this.expect(TokenKind.IDENTIFIER, "Expected identifier in for loop").value;
        let index_identifier = null;
        if (this.peek().kind === TokenKind.COMMA)
        {
            this.eat();
            index_identifier = this.expect(TokenKind.IDENTIFIER, "Expected index identifier after ',' in for loop").value;
        }
        this.expect(TokenKind.K_IN, "Expected 'in' in for loop");
        const iterable = this.parse_expression(false);
        if ([NodeType.RangeExpression, NodeType.StructLiteral, NodeType.MapLiteral].includes(iterable.type) && index_identifier)
            throw_exception({
                type:    "SyntaxError",
                message: "Index identifier can only be used when iterating Arrays, Sets, or Strings.",
                line:    index_identifier.line,
                column:  index_identifier.column
            });

        let body: BlockStatement;
        if (this.peek().kind === TokenKind.LBRACE)
        {
            body = this.parse_block_statement();
        }
        else
        {
            const stmt = this.parse_statement();
            body = {
                type:   NodeType.BlockStatement,
                line:   stmt.line,
                column: stmt.column,
                body:   [stmt]
            };
        }

        const stmt: ForStatement = {
            type: NodeType.ForStatement,
            ...this.loc(startToken),
            identifier,
            iterable,
            body
        };

        if (index_identifier)
            stmt.index_identifier = index_identifier;

        return stmt;
    }

    private parse_while_statement(): WhileStatement
    {
        const startToken = this.peek();
        this.eat(); // while
        const condition = this.parse_expression(false);

        let body: BlockStatement;
        if (this.peek().kind === TokenKind.LBRACE)
        {
            body = this.parse_block_statement();
        }
        else
        {
            const stmt = this.parse_statement();
            body = {
                type:   NodeType.BlockStatement,
                line:   stmt.line,
                column: stmt.column,
                body:   [stmt]
            };
        }

        return {
            type: NodeType.WhileStatement,
            ...this.loc(startToken),
            condition,
            body
        };
    }

    private parse_return_statement(): ReturnStatement
    {
        const startToken = this.peek();
        this.eat(); // return
        const value = this.parse_expression();
        this.expect(TokenKind.SEMICOLON, "Expected ';' after return statement");

        return {
            type: NodeType.ReturnStatement,
            ...this.loc(startToken),
            value
        };
    }

    private parse_block_statement(): BlockStatement
    {
        const startToken = this.peek();
        this.expect(TokenKind.LBRACE, "Expected '{' at start of block");

        const local_hoists: Statement[] = [];
        this.block_stack.push(local_hoists);

        const body: Statement[] = [];
        while (this.peek().kind !== TokenKind.RBRACE && this.peek().kind !== TokenKind.EOF)
        {
            body.push(this.parse_statement());
        }
        this.expect(TokenKind.RBRACE, "Expected '}' at end of block");

        this.block_stack.pop();

        return {
            type: NodeType.BlockStatement,
            ...this.loc(startToken),
            body: [...local_hoists, ...body]
        };
    }

    private parse_expression_statement(): ExpressionStatement
    {
        const expression = this.parse_expression();
        this.expect(TokenKind.SEMICOLON, "Expected ';' after expression statement");

        return {
            type:   NodeType.ExpressionStatement,
            line:   expression.line,
            column: expression.column,
            expression
        };
    }

    private parse_try_statement(): TryStatement
    {
        const startToken = this.peek();
        this.eat(); // try

        let body: BlockStatement;
        if (this.peek().kind === TokenKind.LBRACE)
        {
            body = this.parse_block_statement();
        }
        else
        {
            const stmt = this.parse_statement();
            body = {
                type:   NodeType.BlockStatement,
                line:   stmt.line,
                column: stmt.column,
                body:   [stmt]
            };
        }

        this.expect(TokenKind.K_CATCH, "Expected 'catch' after 'try' block");
        const catch_param = this.expect(TokenKind.IDENTIFIER, "Expected identifier after 'catch'").value;

        let catch_body: BlockStatement;
        if (this.peek().kind === TokenKind.LBRACE)
        {
            catch_body = this.parse_block_statement();
        }
        else
        {
            const stmt = this.parse_statement();
            catch_body = {
                type:   NodeType.BlockStatement,
                line:   stmt.line,
                column: stmt.column,
                body:   [stmt]
            };
        }

        return {
            type: NodeType.TryStatement,
            ...this.loc(startToken),
            body,
            catch_param,
            catch_body
        };
    }

    private parse_import_statement(): ImportStatement
    {
        const startToken = this.peek();
        this.eat(); // consume 'import'
        this.expect(TokenKind.LBRACKET, "Expected '[' after import");

        const specifiers: string[] = [];
        if (this.peek().kind !== TokenKind.RBRACKET)
        {
            do
            {
                specifiers.push(this.expect(TokenKind.IDENTIFIER, "Expected identifier in import list").value);
            } while (this.match(TokenKind.COMMA));
        }
        this.expect(TokenKind.RBRACKET, "Expected ']' after import list");
        this.expect(TokenKind.K_IN, "Expected 'in' after import list");
        const source_token = this.expect(TokenKind.STRING, "Expected module path string");
        const source = source_token.value.slice(1, -1); // Remove quotes
        this.expect(TokenKind.SEMICOLON, "Expected ';' after import statement");

        this.register_imported_aliases(specifiers, source);

        return {
            type: NodeType.ImportStatement,
            ...this.loc(startToken),
            specifiers,
            source
        };
    }

    private parse_break_statement(): BreakStatement
    {
        this.eat(); // consume 'break'
        this.expect(TokenKind.SEMICOLON, "Expected ';' after break");
        return {type: NodeType.BreakStatement};
    }

    private parse_continue_statement(): ContinueStatement
    {
        this.eat(); // consume 'continue'
        this.expect(TokenKind.SEMICOLON, "Expected ';' after continue");
        return {type: NodeType.ContinueStatement};
    }

    // ── Expressions ──────────────────────────────────────────────────

    private parse_expression(allow_struct: boolean = true): Expression
    {
        return this.parse_assignment(allow_struct);
    }

    private parse_assignment(allow_struct: boolean = true): Expression
    {
        const left = this.parse_null_coalesce(allow_struct);

        const assignTokens = [
            TokenKind.ASSIGN, TokenKind.PLUS_ASSIGN, TokenKind.MINUS_ASSIGN,
            TokenKind.STAR_ASSIGN, TokenKind.SLASH_ASSIGN, TokenKind.PERCENT_ASSIGN, TokenKind.CARET_ASSIGN, TokenKind.QUESTION_QUESTION_ASSIGN
        ];

        if (assignTokens.includes(this.peek().kind))
        {
            const operator = this.eat().value;
            const right = this.parse_assignment(allow_struct);
            return {
                type:   NodeType.AssignmentExpression,
                line:   left.line,
                column: left.column,
                operator,
                left,
                right,
            } as AssignmentExpression;
        }

        return left;
    }

    private parse_null_coalesce(allow_struct: boolean = true): Expression
    {
        let left = this.parse_pipe(allow_struct);

        while (this.match(TokenKind.QUESTION_QUESTION))
        {
            const right = this.parse_pipe(allow_struct);
            left = {
                type:     NodeType.BinaryExpression,
                line:     left.line,
                column:   left.column,
                left,
                right,
                operator: "??"
            } as BinaryExpression;
        }

        return left;
    }

    private parse_pipe(allow_struct: boolean = true): Expression
    {
        let left = this.parse_or(allow_struct);

        while (this.peek().kind === TokenKind.PIPE)
        {
            const pipe_token = this.eat();
            const right = this.parse_or(allow_struct);
            left = this.build_pipe_expression(left, right, pipe_token);
        }

        return left;
    }

    private build_pipe_expression(left: Expression, right: Expression, pipe_token: Token<any>): Expression
    {
        const location = {
            line:   left.line ?? pipe_token.line,
            column: left.column ?? pipe_token.column
        };

        if (right.type === NodeType.CallExpression)
        {
            const call = right as CallExpression;
            return {
                type:      NodeType.CallExpression,
                ...location,
                callee:    call.callee,
                arguments: [left, ...call.arguments]
            } as CallExpression;
        }

        if (
            right.type === NodeType.Identifier ||
            right.type === NodeType.MemberExpression ||
            right.type === NodeType.StaticMemberExpression
        )
        {
            return {
                type:      NodeType.CallExpression,
                ...location,
                callee:    right,
                arguments: [left]
            } as CallExpression;
        }

        return throw_exception({
            type:    "Parser",
            message: "The right-hand side of '|>' must be a function call or callable name.",
            line:    pipe_token.line,
            column:  pipe_token.column
        });
    }

    private parse_and(allow_struct: boolean = true): Expression
    {
        let left = this.parse_bor(allow_struct);

        while (this.match(TokenKind.AND))
        {
            const right = this.parse_bor(allow_struct);
            left = {
                type:     NodeType.BinaryExpression,
                line:     left.line,
                column:   left.column,
                left,
                right,
                operator: "and"
            } as BinaryExpression;
        }

        return left;
    }

    private parse_bor(allow_struct: boolean = true): Expression
    {
        let left = this.parse_bxor(allow_struct);

        while (this.match(TokenKind.BOR))
        {
            const right = this.parse_bxor(allow_struct);
            left = {
                type:     NodeType.BinaryExpression,
                line:     left.line,
                column:   left.column,
                left,
                right,
                operator: "bor"
            } as BinaryExpression;
        }

        return left;
    }

    private parse_bxor(allow_struct: boolean = true): Expression
    {
        let left = this.parse_band(allow_struct);

        while (this.match(TokenKind.BXOR))
        {
            const right = this.parse_band(allow_struct);
            left = {
                type:     NodeType.BinaryExpression,
                line:     left.line,
                column:   left.column,
                left,
                right,
                operator: "bxor"
            } as BinaryExpression;
        }

        return left;
    }

    private parse_band(allow_struct: boolean = true): Expression
    {
        let left = this.parse_equality(allow_struct);

        while (this.match(TokenKind.BAND))
        {
            const right = this.parse_equality(allow_struct);
            left = {
                type:     NodeType.BinaryExpression,
                line:     left.line,
                column:   left.column,
                left,
                right,
                operator: "band"
            } as BinaryExpression;
        }

        return left;
    }

    private parse_or(allow_struct: boolean = true): Expression
    {
        let left = this.parse_xor(allow_struct);

        while (this.match(TokenKind.OR))
        {
            const right = this.parse_xor(allow_struct);
            left = {
                type:     NodeType.BinaryExpression,
                line:     left.line,
                column:   left.column,
                left,
                right,
                operator: "or"
            } as BinaryExpression;
        }

        return left;
    }

    private parse_xor(allow_struct: boolean = true): Expression
    {
        let left = this.parse_and(allow_struct);

        while (this.match(TokenKind.XOR))
        {
            const right = this.parse_and(allow_struct);
            left = {
                type:     NodeType.BinaryExpression,
                line:     left.line,
                column:   left.column,
                left,
                right,
                operator: "xor"
            } as BinaryExpression;
        }

        return left;
    }


    private parse_equality(allow_struct: boolean = true): Expression
    {
        let left = this.parse_relational(allow_struct);

        while (this.peek().kind === TokenKind.EQUAL || this.peek().kind === TokenKind.NOT_EQUAL || this.peek().kind === TokenKind.IS)
        {
            const operator = this.eat().value;
            const right = this.parse_relational(allow_struct);
            left = {
                type:   NodeType.BinaryExpression,
                line:   left.line,
                column: left.column,
                left,
                right,
                operator
            } as BinaryExpression;
        }

        return left;
    }

    private parse_relational(allow_struct: boolean = true): Expression
    {
        const first = this.parse_shift(allow_struct);
        const operands: Expression[] = [first];
        const operators: string[] = [];

        while ([TokenKind.LESS, TokenKind.GREATER, TokenKind.LESS_EQUAL, TokenKind.GREATER_EQUAL].includes(this.peek().kind))
        {
            operators.push(this.eat().value);
            operands.push(this.parse_shift(allow_struct));
        }

        if (operators.length === 0)
        {
            return first;
        }

        if (operators.length === 1)
        {
            return {
                type:     NodeType.BinaryExpression,
                line:     first.line,
                column:   first.column,
                left:     operands[0]!,
                right:    operands[1]!,
                operator: operators[0]!
            } as BinaryExpression;
        }

        return {
            type:   NodeType.ChainedComparisonExpression,
            line:   first.line,
            column: first.column,
            operands,
            operators
        } as ChainedComparisonExpression;
    }

    private parse_shift(allow_struct: boolean = true): Expression
    {
        let left = this.parse_range(allow_struct);

        while (this.peek().kind === TokenKind.BSHL || this.peek().kind === TokenKind.BSHR)
        {
            const operator = this.eat().value;
            const right = this.parse_range(allow_struct);
            left = {
                type:   NodeType.BinaryExpression,
                line:   left.line,
                column: left.column,
                left,
                right,
                operator
            } as BinaryExpression;
        }

        return left;
    }

    private parse_range(allow_struct: boolean = true): Expression
    {
        let left = this.parse_additive(allow_struct);

        if (this.match(TokenKind.DOT_DOT))
        {
            const second = this.parse_additive(allow_struct);

            if (this.match(TokenKind.DOT_DOT))
            {
                const end = this.parse_additive(allow_struct);
                return {
                    type:   NodeType.RangeExpression,
                    line:   left.line,
                    column: left.column,
                    start:  left,
                    step:   second,
                    end
                } as RangeExpression;
            }

            return {
                type:   NodeType.RangeExpression,
                line:   left.line,
                column: left.column,
                start:  left,
                end:    second
            } as RangeExpression;
        }

        return left;
    }

    private parse_additive(allow_struct: boolean = true): Expression
    {
        let left = this.parse_multiplicative(allow_struct);

        while (this.peek().kind === TokenKind.PLUS || this.peek().kind === TokenKind.MINUS)
        {
            const operator = this.eat().value;
            const right = this.parse_multiplicative(allow_struct);
            left = {
                type:   NodeType.BinaryExpression,
                line:   left.line,
                column: left.column,
                left,
                right,
                operator
            } as BinaryExpression;
        }

        return left;
    }

    private parse_multiplicative(allow_struct: boolean = true): Expression
    {
        let left = this.parse_unary(allow_struct);

        while ([TokenKind.STAR, TokenKind.CARET, TokenKind.SLASH, TokenKind.PERCENT].includes(this.peek().kind))
        {
            const operator = this.eat().value;
            const right = this.parse_unary(allow_struct);
            left = {
                type:   NodeType.BinaryExpression,
                line:   left.line,
                column: left.column,
                left,
                right,
                operator
            } as BinaryExpression;
        }

        return left;
    }

    private parse_unary(allow_struct: boolean = true): Expression
    {
        const token = this.peek();

        if (token.kind === TokenKind.AT)
        {
            this.eat(); // consume '@'
            const argument = this.parse_unary(allow_struct);
            const location = this.loc(token);

            return {
                type: NodeType.CallExpression,
                ...location,
                callee: {
                    type: NodeType.StaticMemberExpression,
                    ...location,
                    object: {type: NodeType.Identifier, name: "reflect", ...location} as Identifier,
                    property: {type: NodeType.Identifier, name: "clone", ...location} as Identifier
                } as StaticMemberExpression,
                arguments: [argument]
            } as CallExpression;
        }

        if (token.kind === TokenKind.NOT || token.kind === TokenKind.MINUS)
        {
            const opToken = this.eat();
            const operator = opToken.value;
            const argument = this.parse_unary(allow_struct);
            return {
                type: NodeType.UnaryExpression,
                ...this.loc(opToken),
                operator,
                argument
            } as UnaryExpression;
        }

        return this.parse_postfix(allow_struct);
    }

    private parse_postfix(allow_struct: boolean = true): Expression
    {
        let left = this.parse_primary(allow_struct);

        while (true)
        {
            if (this.match(TokenKind.LPAREN))
            {
                const args: Expression[] = [];
                if (this.peek().kind !== TokenKind.RPAREN)
                {
                    do
                    {
                        args.push(this.parse_expression(true));
                    } while (this.match(TokenKind.COMMA));
                }
                this.expect(TokenKind.RPAREN, "Expected ')' after arguments");
                left = {
                    type:      NodeType.CallExpression,
                    line:      left.line,
                    column:    left.column,
                    callee:    left,
                    arguments: args
                } as CallExpression;
            }
            else if (this.match(TokenKind.LBRACKET))
            {
                const index = this.parse_expression(true);
                this.expect(TokenKind.RBRACKET, "Expected ']' after index");
                left = {
                    type:   NodeType.IndexExpression,
                    line:   left.line,
                    column: left.column,
                    object: left,
                    index
                } as IndexExpression;
            }
            else if (this.match(TokenKind.DOT))
            {
                const property = this.expect(TokenKind.IDENTIFIER, "Expected identifier after '.'").value;
                left = {
                    type:     NodeType.MemberExpression,
                    line:     left.line,
                    column:   left.column,
                    object:   left,
                    property: {type: NodeType.Identifier, name: property} as Identifier
                } as MemberExpression;
            }
            else if (this.match(TokenKind.DOUBLE_COLON))
            {
                const property = this.expect(TokenKind.IDENTIFIER, "Expected identifier after '::'").value;
                left = {
                    type:     NodeType.StaticMemberExpression,
                    line:     left.line,
                    column:   left.column,
                    object:   left,
                    property: {type: NodeType.Identifier, name: property} as Identifier
                } as StaticMemberExpression;
            }
            else
            {
                break;
            }
        }

        return left;
    }

    private parse_primary(allow_struct: boolean = true): Expression
    {
        const token = this.peek();

        if (token.kind === TokenKind.K_FUNC || token.kind === TokenKind.K_PROC)
        {
            const is_proc = token.kind === TokenKind.K_PROC;
            const hidden_name = `__lambda_${Parser.global_lambda_counter++}`;

            this.eat(); // func or proc
            this.expect(TokenKind.LPAREN, "Expected '(' after anonymous function keyword");
            const parameters = this.parse_parameters();
            this.expect(TokenKind.RPAREN, "Expected ')' after parameters");

            let body: BlockStatement;

            if (this.peek().kind === TokenKind.LBRACE)
            {
                body = this.parse_block_statement();
            }
            else
            {
                const expr = this.parse_expression();

                const stmt = is_proc
                    ? {
                        type:       NodeType.ExpressionStatement,
                        line:       expr.line,
                        column:     expr.column,
                        expression: expr
                    } as ExpressionStatement
                    : {
                        type:   NodeType.ReturnStatement,
                        line:   expr.line,
                        column: expr.column,
                        value:  expr
                    } as ReturnStatement;

                body = {
                    type:   NodeType.BlockStatement,
                    line:   expr.line,
                    column: expr.column,
                    body:   [stmt]
                };
            }

            const hidden_decl = is_proc
                ? {
                    type:       NodeType.ProcedureDeclaration,
                    identifier: hidden_name,
                    parameters,
                    body,
                    is_pub:     false, ...this.loc(token)
                } as ProcedureDeclaration
                : {
                    type:        NodeType.FunctionDeclaration,
                    identifier:  hidden_name,
                    parameters,
                    body,
                    is_pub:      false,
                    return_type: undefined, ...this.loc(token)
                } as FunctionDeclaration;

            if (this.block_stack.length > 0)
            {
                this.block_stack[this.block_stack.length - 1]!.push(hidden_decl);
            }
            else
            {
                this.top_level_hoists.push(hidden_decl);
            }

            return {type: NodeType.Identifier, name: hidden_name, ...this.loc(token)} as Identifier;
        }

        switch (token.kind)
        {
            case TokenKind.K_IF:
                return this.parse_conditional_expression();

            case TokenKind.K_WHEN:
                return this.parse_when_expression();

            case TokenKind.NUMBER:
                this.eat();
                return {
                    type: NodeType.NumericLiteral,
                    ...this.loc(token),
                    value: parseFloat(token.value.replace(/_/g, ""))
                } as NumericLiteral;

            case TokenKind.STRING:
                this.eat();
                const rawValue = token.value.slice(1, -1);
                return {
                    type: NodeType.StringLiteral,
                    ...this.loc(token),
                    value: this.unescape_string(rawValue),
                } as StringLiteral;

            case TokenKind.K_TRUE:
            case TokenKind.K_FALSE:
                this.eat();
                return {
                    type: NodeType.BooleanLiteral,
                    ...this.loc(token),
                    value: token.kind === TokenKind.K_TRUE
                } as BooleanLiteral;

            case TokenKind.K_NULL:
                this.eat();
                return {
                    type: NodeType.NullLiteral,
                    ...this.loc(token)
                } as NullLiteral;

            case TokenKind.K_STRUCT:
            case TokenKind.IDENTIFIER:
                this.eat();
                // Check for struct literal: Identifier { ... }
                if (allow_struct && this.peek().kind === TokenKind.LBRACE)
                {
                    this.eat(); // {
                    const properties: StructProperty[] = [];
                    if (this.peek().kind !== TokenKind.RBRACE)
                    {
                        do
                        {
                            const name = this.expect(TokenKind.IDENTIFIER, "Expected property name").value;
                            this.expect(TokenKind.COLON, "Expected ':' after property name");
                            const value = this.parse_expression(true);
                            properties.push({name, value});
                        } while (this.match(TokenKind.COMMA));
                    }
                    this.expect(TokenKind.RBRACE, "Expected '}' after struct properties");
                    return {
                        type: NodeType.StructLiteral,
                        ...this.loc(token),
                        identifier: token.value,
                        properties
                    } as StructLiteral;
                }
                return {
                    type: NodeType.Identifier,
                    ...this.loc(token),
                    name: token.value
                } as Identifier;

            case TokenKind.LPAREN:
                this.eat();
                const expression = this.parse_expression(true);
                this.expect(TokenKind.RPAREN, "Expected ')' after expression");
                // Parenthesized expression keeps the inner expression's location
                return expression;

            case TokenKind.LBRACKET:
                this.eat();
                const elements: Expression[] = [];
                if (this.peek().kind !== TokenKind.RBRACKET)
                {
                    do
                    {
                        elements.push(this.parse_expression(true));
                    } while (this.match(TokenKind.COMMA));
                }
                this.expect(TokenKind.RBRACKET, "Expected ']' after array elements");
                return {
                    type: NodeType.ArrayLiteral,
                    ...this.loc(token),
                    elements
                } as ArrayLiteral;
            case TokenKind.HASH:
                this.eat();
                this.expect(TokenKind.LBRACKET, "Expected '[' after '#' for set literal");
                const set_elements: Expression[] = [];
                if (this.peek().kind !== TokenKind.RBRACKET)
                {
                    do
                    {
                        set_elements.push(this.parse_expression(true));
                    } while (this.match(TokenKind.COMMA));
                }
                this.expect(TokenKind.RBRACKET, "Expected ']' after set elements");
                return {
                    type: NodeType.SetLiteral,
                    ...this.loc(token),
                    elements: set_elements
                } as SetLiteral;
            case TokenKind.LBRACE:
                this.eat(); // consume '{'
                const map_entries: MapEntry[] = [];
                if (this.peek().kind !== TokenKind.RBRACE)
                {
                    do
                    {
                        const key = this.parse_expression(true);
                        this.expect(TokenKind.COLON, "Expected ':' after map key");
                        const value = this.parse_expression(true);
                        map_entries.push({key, value});
                    } while (this.match(TokenKind.COMMA));
                }
                this.expect(TokenKind.RBRACE, "Expected '}' after map entries");
                return {
                    type: NodeType.MapLiteral,
                    ...this.loc(token),
                    entries: map_entries
                } as MapLiteral;
            default:
                return throw_exception({
                    type:    'Parser',
                    message: `Unexpected ${this.describe_token(token)} at line ${token.line}, column ${token.column}.${format_token_suggestions(token.value)}`,
                    line:    token.line,
                    column:  token.column
                });
        }
    }

    private parse_conditional_expression(): ConditionalExpression
    {
        const startToken = this.expect(TokenKind.K_IF, "Expected 'if'");
        const expression_start = this.pos;

        let depth = 0;
        let nested_ifs = 0;
        let else_pos = -1;

        for (let i = this.pos; i < Math.min(this.tokens.length, this.limit); i++)
        {
            const kind = this.tokens[i]!.kind;

            if (kind === TokenKind.LPAREN || kind === TokenKind.LBRACKET || kind === TokenKind.LBRACE)
            {
                depth++;
            }
            else if (kind === TokenKind.RPAREN || kind === TokenKind.RBRACKET || kind === TokenKind.RBRACE)
            {
                if (depth === 0) break;
                depth--;
            }
            else if (depth === 0)
            {
                if (kind === TokenKind.K_IF)
                {
                    nested_ifs++;
                }
                else if (kind === TokenKind.K_ELSE)
                {
                    if (nested_ifs === 0)
                    {
                        else_pos = i;
                        break;
                    }
                    nested_ifs--;
                }
                else if (kind === TokenKind.SEMICOLON || kind === TokenKind.COMMA || kind === TokenKind.EOF)
                {
                    break;
                }
            }
        }

        if (else_pos === -1)
        {
            return throw_exception({
                type:    "Parser",
                message: "Expected 'else' in conditional expression",
                line:    startToken.line,
                column:  startToken.column
            });
        }

        let split = -1;
        for (let k = expression_start + 1; k < else_pos; k++)
        {
            if (this.parses_fully(this.tokens.slice(expression_start, k), false) &&
                this.parses_fully(this.tokens.slice(k, else_pos), true))
            {
                split = k;
                break;
            }
        }

        if (split === -1)
        {
            return throw_exception({
                type:    "Parser",
                message: "Invalid conditional expression: could not separate condition and consequent",
                line:    startToken.line,
                column:  startToken.column
            });
        }

        const previous_limit = this.limit;

        this.limit = split;
        const condition = this.parse_expression(false);
        this.limit = previous_limit;
        if (this.pos !== split)
        {
            return throw_exception({
                type:    "Parser",
                message: "Invalid conditional expression: could not parse condition",
                line:    startToken.line,
                column:  startToken.column
            });
        }

        this.limit = else_pos;
        const consequent = this.parse_expression();
        this.limit = previous_limit;
        if (this.pos !== else_pos)
        {
            return throw_exception({
                type:    "Parser",
                message: "Invalid conditional expression: could not parse consequent",
                line:    startToken.line,
                column:  startToken.column
            });
        }

        this.expect(TokenKind.K_ELSE, "Expected 'else' in conditional expression");
        const alternate = this.parse_expression();

        return {
            type: NodeType.ConditionalExpression,
            ...this.loc(startToken),
            condition,
            consequent,
            alternate
        } as ConditionalExpression;
    }

    private parses_fully(tokens: Token<any>[], allow_struct: boolean): boolean
    {
        if (tokens.length === 0) return false;

        const sub_parser = new Parser([...tokens, {
            kind:   TokenKind.EOF,
            value:  null,
            line:   0,
            column: 0,
            offset: 0
        }]);
        try
        {
            sub_parser.parse_expression(allow_struct);
            return sub_parser.pos === tokens.length;
        }
        catch
        {
            return false;
        }
    }

    // ── Type Annotations & Parameters ────────────────────────────────

    private parse_type_names(message: string): string[]
    {
        const names: string[] = [];
        names.push(this.expect(TokenKind.IDENTIFIER, message).value);

        while (this.match(TokenKind.OR))
        {
            names.push(this.expect(TokenKind.IDENTIFIER, "Expected type name after 'or'").value);
        }

        return names;
    }

    private parse_type_annotation(): TypeAnnotation
    {
        const startToken = this.peek();
        this.expect(TokenKind.COLON, "Expected ':' before type annotation");

        const names = this.parse_type_names("Expected type name after ':'");

        return {
            type: NodeType.TypeAnnotation,
            ...this.loc(startToken),
            names: this.expand_type_names(names, startToken)
        } as TypeAnnotation;
    }

    private parse_parameters(): Parameter[]
    {
        const parameters: Parameter[] = [];
        if (this.peek().kind !== TokenKind.RPAREN)
        {
            let has_seen_optional = false;
            do
            {
                const name = this.expect(TokenKind.IDENTIFIER, "Expected parameter name").value;
                let type_annotation: TypeAnnotation | undefined;
                if (this.peek().kind === TokenKind.COLON)
                {
                    type_annotation = this.parse_type_annotation();
                }

                let default_value: Expression | undefined;
                if (this.match(TokenKind.ASSIGN))
                {
                    has_seen_optional = true;
                    default_value = this.parse_expression();
                }
                else if (has_seen_optional)
                {
                    return throw_exception({
                        type:    "SyntaxError",
                        message: `Required parameter '${name}' cannot follow an optional parameter.`,
                        line:    this.peek().line,
                        column:  this.peek().column
                    });
                }

                parameters.push({name, type_annotation, default_value});
            } while (this.match(TokenKind.COMMA));
        }
        return parameters;
    }

    private unescape_string(raw: string): string
    {
        return raw.replace(/\\(n|t|r|"|\\|x([0-9a-fA-F]{2}))/g, (_match, seq, hex) =>
        {
            switch (seq)
            {
                case 'n':
                    return '\n';
                case 't':
                    return '\t';
                case 'r':
                    return '\r';
                case '"':
                    return '"';
                case '\\':
                    return '\\';
                default:
                    if (hex) return String.fromCharCode(parseInt(hex, 16));
                    return _match;
            }
        });
    }
}