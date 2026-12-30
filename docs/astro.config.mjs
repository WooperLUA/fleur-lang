import {defineConfig} from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightThemeBlack from 'starlight-theme-black';
import fleur_grammar from './fleur.tmLanguage.json';

export default defineConfig({
    base:          '/fleur-lang/',
    trailingSlash: 'always',
    integrations:  [
        starlight({
            title:          'Fleur',
            logo:           {
                src: './src/assets/fleur-logo.png',
            },
            favicon:        '/favicon.svg',
            customCss:      ['./src/styles/custom.css'],
            expressiveCode: {
                shiki: {
                    langs:     [fleur_grammar],
                    langAlias: {
                        'flr': 'fleur'
                    },
                },
            },
            plugins:        [starlightThemeBlack({})],
            social:         [{icon: 'github', label: 'GitHub', href: 'https://github.com/WooperLUA/fleur-lang'}],
            sidebar:        [
                {
                    label: 'Guides',
                    items: [
                        {label: 'Getting Started', slug: 'guides/getting-started'},
                        {
                            label: 'Language Basics', items: [
                                {label: 'Variables', slug: 'guides/variables'},
                                {label: 'Data Types', slug: 'guides/data-types'},
                                {label: 'Operators', slug: 'guides/operators'},
                                {label: 'Deep Equality', slug: 'guides/deep-equality'},
                                {label: 'Clone Operator', slug: 'guides/clone-operator'},
                                {label: 'Pipe Operator', slug: 'guides/pipe-operator'},
                                {label: 'Null Coalescing', slug: 'guides/null-coalescing'},
                            ]
                        },
                        {
                            label: 'Control Flow', items: [
                                {label: 'Conditionals', slug: 'guides/conditionals'},
                                {label: 'When', slug: 'guides/when'},
                                {label: 'Loops', slug: 'guides/loops'},
                                {label: 'Error Handling', slug: 'guides/error-handling'},
                            ]
                        },
                        {label: 'Functions & Procedures', slug: 'guides/functions'},
                        {label: 'Modules & Imports', slug: 'guides/modules'},
                        {label: 'Type Annotations', slug: 'guides/type-annotations'},
                        {
                            label: 'Packet Manager', items: [
                                {label: 'Overview', slug: 'guides/packet-manager'},
                                {label: 'Project Setup', slug: 'guides/packet-manager/project-setup'},
                                {label: 'Dependencies', slug: 'guides/packet-manager/dependencies'},
                                {label: 'Imports & Aliases', slug: 'guides/packet-manager/aliases'},
                                {label: 'Versioning & Publishing', slug: 'guides/packet-manager/versioning'},
                            ]
                        },
                        {
                            label: 'Data Structures', items: [
                                {label: 'Arrays', slug: 'guides/arrays'},
                                {label: 'Sets', slug: 'guides/sets'},
                                {label: 'Maps', slug: 'guides/maps'},
                                {label: 'Structs', slug: 'guides/structs'},
                                {label: 'Ranges', slug: 'guides/ranges'},
                                {label: 'Errors', slug: 'guides/errors'},
                            ]
                        },
                        {
                            label: 'Standard Library', items: [
                                {label: 'Overview', slug: 'guides/stdlib'},
                                {label: 'crypto', slug: 'guides/stdlib/crypto'},
                                {label: 'dir', slug: 'guides/stdlib/dir'},
                                {label: 'encoding', slug: 'guides/stdlib/encoding'},
                                {label: 'ffi', slug: 'guides/stdlib/ffi'},
                                {label: 'file', slug: 'guides/stdlib/file'},
                                {label: 'http', slug: 'guides/stdlib/http'},
                                {label: 'io', slug: 'guides/stdlib/io'},
                                {label: 'json', slug: 'guides/stdlib/json'},
                                {label: 'math', slug: 'guides/stdlib/math'},
                                {label: 'os', slug: 'guides/stdlib/os'},
                                {label: 'reflect', slug: 'guides/stdlib/reflect'},
                                {label: 'regex', slug: 'guides/stdlib/regex'},
                                {label: 'str', slug: 'guides/stdlib/str'},
                                {label: 'test', slug: 'guides/stdlib/test'},
                                {label: 'time', slug: 'guides/stdlib/time'},
                                {label: 'tui', slug: 'guides/stdlib/tui'},
                                {label: 'types', slug: 'guides/stdlib/types'},
                                {label: 'yaml', slug: 'guides/stdlib/yaml'},
                            ]
                        },
                    ],
                },
            ],
        }),
    ],
});