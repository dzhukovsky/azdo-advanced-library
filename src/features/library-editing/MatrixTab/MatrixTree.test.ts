import { describe, expect, test } from 'bun:test';
import { MatrixDataProvider } from '@/features/library-editing/MatrixDataProvider';
import { createFilterFunc } from './MatrixTree';

const GROUP_IDS = [10, 20];

const provider = () =>
  new MatrixDataProvider([
    {
      id: 10,
      name: 'env.dev',
      variables: { Timeout: { value: '30', isSecret: false } },
    },
    {
      id: 20,
      name: 'env.prod',
      variables: { Timeout: { value: '30', isSecret: false } },
    },
  ] as never);

describe('MatrixTree createFilterFunc', () => {
  test('hides an existing variable that does not match the filter', () => {
    const [existing] = provider().variables.value;

    expect(
      createFilterFunc(false, GROUP_IDS)(
        { type: 'variable', data: existing },
        'retries',
      ),
    ).toBe(false);
  });

  test('hides an existing variable with equal values while hiding equal rows', () => {
    const [existing] = provider().variables.value;

    expect(
      createFilterFunc(true, GROUP_IDS)(
        { type: 'variable', data: existing },
        '',
      ),
    ).toBe(false);
  });

  test('keeps a variable added in this session visible under the keyword filter', () => {
    const added = provider().addNewVariable();

    expect(
      createFilterFunc(false, GROUP_IDS)(
        { type: 'variable', data: added },
        'retries',
      ),
    ).toBe(true);
  });

  test('keeps a variable added in this session visible while hiding equal rows', () => {
    const added = provider().addNewVariable();

    expect(
      createFilterFunc(true, GROUP_IDS)({ type: 'variable', data: added }, ''),
    ).toBe(true);
  });
});
