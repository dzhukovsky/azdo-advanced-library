import { describe, expect, test } from 'bun:test';
import { MatrixDataProvider } from '@/features/library-editing/MatrixDataProvider';
import { createFilterFunc, resizeColumn } from './MatrixTree';

describe('resizeColumn', () => {
  test('widens a column into the columns to its right, keeping those to its left', () => {
    expect(resizeColumn([300, 200, 200, 200], 1, 260)).toEqual([
      300, 260, 170, 170,
    ]);
  });

  test('narrows a column by giving the space to the columns to its right', () => {
    expect(resizeColumn([300, 200, 200, 200], 1, 140)).toEqual([
      300, 140, 230, 230,
    ]);
  });

  test('evens out the columns to its right', () => {
    expect(resizeColumn([300, 200, 300, 100], 1, 200)).toEqual([
      300, 200, 200, 200,
    ]);
  });

  test('stops widening once the columns to its right reach the minimum', () => {
    expect(resizeColumn([300, 200, 150, 150], 1, 500)).toEqual([
      300, 300, 100, 100,
    ]);
  });

  test('stops narrowing at the minimum', () => {
    expect(resizeColumn([300, 200, 200, 200], 1, 10)).toEqual([
      300, 100, 250, 250,
    ]);
  });

  test('keeps the total width', () => {
    const widths = resizeColumn([280.5, 209.25, 208.5, 209.75], 0, 333);

    expect(widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(908);
  });
});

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
