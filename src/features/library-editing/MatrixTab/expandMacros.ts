import type {
  GroupId,
  ObservableMatrixVariable,
} from '@/features/variable-groups/models';

export type MacroSegment =
  | { type: 'text'; text: string }
  | {
      type: 'reference';
      raw: string;
      status: 'expanded';
      segments: MacroSegment[];
    }
  | { type: 'reference'; raw: string; status: 'unresolved' | 'cycle' };

export const SECRET_MASK = '******';

export type ResolveMacro = (name: string) => string | undefined;

const MACRO = /\$\([^()\s]+\)/g;

export const hasMacros = (value: string) => value.search(MACRO) !== -1;

const expand = (
  value: string,
  resolve: ResolveMacro,
  path: Set<string>,
): MacroSegment[] => {
  const segments: MacroSegment[] = [];
  let last = 0;

  for (const match of value.matchAll(MACRO)) {
    const [raw] = match;
    if (match.index > last) {
      segments.push({ type: 'text', text: value.slice(last, match.index) });
    }
    last = match.index + raw.length;

    const name = raw.slice(2, -1);
    const key = name.toLowerCase();
    if (path.has(key)) {
      segments.push({ type: 'reference', raw, status: 'cycle' });
      continue;
    }

    const resolved = resolve(name);
    if (resolved === undefined) {
      segments.push({ type: 'reference', raw, status: 'unresolved' });
      continue;
    }

    path.add(key);
    segments.push({
      type: 'reference',
      raw,
      status: 'expanded',
      segments: expand(resolved, resolve, path),
    });
    path.delete(key);
  }

  if (last < value.length) {
    segments.push({ type: 'text', text: value.slice(last) });
  }

  return segments;
};

export const expandMacros = (
  value: string,
  resolve: ResolveMacro,
  ownerName: string,
): MacroSegment[] => expand(value, resolve, new Set([ownerName.toLowerCase()]));

export const markMacros = (value: string): MacroSegment[] =>
  expand(value, () => undefined, new Set()).map((segment) =>
    segment.type === 'text'
      ? segment
      : {
          type: 'reference',
          raw: segment.raw,
          status: 'expanded',
          segments: [{ type: 'text', text: segment.raw }],
        },
  );

export const createGroupResolver = (
  variables: readonly ObservableMatrixVariable[],
  groupId: GroupId,
): ResolveMacro => {
  const byName = new Map<string, ObservableMatrixVariable>();
  for (const variable of variables) {
    const name = variable.name.name.value;
    if (name && variable.name.present.value) {
      byName.set(name.toLowerCase(), variable);
    }
  }

  return (name) => {
    const variable = byName.get(name.toLowerCase());
    const cell = variable?.values[groupId];
    if (!variable || !cell?.present.value) {
      return undefined;
    }
    return (variable.name.isSecret.value ?? cell.isSecretInitial)
      ? SECRET_MASK
      : cell.value.value;
  };
};
