import { describe, expect, test } from 'bun:test';
import { ObservableMatrixVariable } from '@/features/variable-groups/models';
import {
  createGroupResolver,
  expandMacros,
  hasMacros,
  markMacros,
  type ResolveMacro,
  SECRET_MASK,
} from './expandMacros';

const resolver =
  (values: Record<string, string>): ResolveMacro =>
  (name) =>
    values[name.toLowerCase()];

const text = (value: string) => ({ type: 'text', text: value });

describe('expandMacros', () => {
  test('keeps text without references as one text segment', () => {
    expect(expandMacros('plain', resolver({}), 'owner')).toEqual([
      text('plain'),
    ]);
  });

  test('expands a reference and keeps the surrounding text', () => {
    expect(
      expandMacros('https://$(host):443', resolver({ host: 'api' }), 'url'),
    ).toEqual([
      text('https://'),
      {
        type: 'reference',
        raw: '$(host)',
        status: 'expanded',
        segments: [text('api')],
      },
      text(':443'),
    ]);
  });

  test('expands nested references recursively', () => {
    expect(
      expandMacros(
        '$(url)',
        resolver({ url: 'https://$(host)', host: 'api' }),
        'endpoint',
      ),
    ).toEqual([
      {
        type: 'reference',
        raw: '$(url)',
        status: 'expanded',
        segments: [
          text('https://'),
          {
            type: 'reference',
            raw: '$(host)',
            status: 'expanded',
            segments: [text('api')],
          },
        ],
      },
    ]);
  });

  test('matches names case-insensitively', () => {
    expect(expandMacros('$(HOST)', resolver({ host: 'api' }), 'x')).toEqual([
      {
        type: 'reference',
        raw: '$(HOST)',
        status: 'expanded',
        segments: [text('api')],
      },
    ]);
  });

  test('leaves an unknown reference as written', () => {
    expect(expandMacros('$(missing)', resolver({}), 'x')).toEqual([
      { type: 'reference', raw: '$(missing)', status: 'unresolved' },
    ]);
  });

  test('marks a reference to the owner itself as a cycle', () => {
    expect(
      expandMacros('a$(Self)', resolver({ self: 'a$(Self)' }), 'self'),
    ).toEqual([
      text('a'),
      { type: 'reference', raw: '$(Self)', status: 'cycle' },
    ]);
  });

  test('marks a mutual reference as a cycle at the point it loops', () => {
    expect(
      expandMacros('$(b)', resolver({ a: '$(b)', b: '$(a)' }), 'a'),
    ).toEqual([
      {
        type: 'reference',
        raw: '$(b)',
        status: 'expanded',
        segments: [{ type: 'reference', raw: '$(a)', status: 'cycle' }],
      },
    ]);
  });

  test('expands the same reference twice side by side', () => {
    const expanded = {
      type: 'reference',
      raw: '$(x)',
      status: 'expanded',
      segments: [text('1')],
    };
    expect(expandMacros('$(x)$(x)', resolver({ x: '1' }), 'y')).toEqual([
      expanded,
      expanded,
    ]);
  });

  test('expands a reference to an empty value into no segments', () => {
    expect(expandMacros('$(empty)', resolver({ empty: '' }), 'x')).toEqual([
      { type: 'reference', raw: '$(empty)', status: 'expanded', segments: [] },
    ]);
  });

  test.each(['$(', '$( x )', '$(a b)', '$()', '$(a(b))'])(
    'treats malformed %p as plain text',
    (value) => {
      expect(hasMacros(value)).toBe(false);
      expect(expandMacros(value, resolver({ a: '1', x: '1' }), 'y')).toEqual([
        text(value),
      ]);
    },
  );

  test('detects references', () => {
    expect(hasMacros('x $(a) y')).toBe(true);
    expect(hasMacros('no refs')).toBe(false);
  });
});

describe('markMacros', () => {
  test('marks every reference as itself, without resolving or cycle checks', () => {
    expect(markMacros('a $(Self) b $(Other)')).toEqual([
      { type: 'text', text: 'a ' },
      {
        type: 'reference',
        raw: '$(Self)',
        status: 'expanded',
        segments: [{ type: 'text', text: '$(Self)' }],
      },
      { type: 'text', text: ' b ' },
      {
        type: 'reference',
        raw: '$(Other)',
        status: 'expanded',
        segments: [{ type: 'text', text: '$(Other)' }],
      },
    ]);
  });
});

describe('createGroupResolver', () => {
  const variables = () => [
    new ObservableMatrixVariable(
      'Host',
      { 10: { value: 'api', isSecret: false } } as never,
      [10, 20],
    ),
    new ObservableMatrixVariable(
      'Token',
      { 10: { value: 'hidden', isSecret: true } } as never,
      [10],
    ),
  ];

  test('returns the value from the same group, matching names case-insensitively', () => {
    expect(createGroupResolver(variables(), 10)('host')).toBe('api');
  });

  test('does not resolve a missing (NULL) cell of the group', () => {
    expect(createGroupResolver(variables(), 20)('Host')).toBeUndefined();
  });

  test('resolves a secret to the mask, never to its value', () => {
    expect(createGroupResolver(variables(), 10)('Token')).toBe(SECRET_MASK);
  });

  test('does not resolve a deleted cell', () => {
    const all = variables();
    all[0].deleteVariable(10);
    expect(createGroupResolver(all, 10)('Host')).toBeUndefined();
  });

  test('resolves the current, unsaved value', () => {
    const all = variables();
    all[0].values[10].value.value = 'edited';
    expect(createGroupResolver(all, 10)('Host')).toBe('edited');
  });
});
