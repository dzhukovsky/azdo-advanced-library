import { describe, expect, test } from 'bun:test';
import {
  ObservableVariable,
  ObservableVariableGroup,
} from '@/features/variable-groups/models';
import { filterFunc } from './HomeTree';

const group = new ObservableVariableGroup(
  1,
  'env.dev',
  [new ObservableVariable('ConnectionString', 'server=db', false, false)],
  false,
);

describe('HomeTree filterFunc', () => {
  test('hides an existing variable that does not match the filter', () => {
    const [existing] = group.variables.value;

    expect(
      filterFunc({ type: 'groupVariable', data: existing }, 'timeout'),
    ).toBe(false);
  });

  test('keeps a variable added in this session visible whatever the filter', () => {
    const added = group.addVariable();

    expect(filterFunc({ type: 'groupVariable', data: added }, 'timeout')).toBe(
      true,
    );

    added.name.value = 'Retries';
    expect(filterFunc({ type: 'groupVariable', data: added }, 'timeout')).toBe(
      true,
    );
  });
});
