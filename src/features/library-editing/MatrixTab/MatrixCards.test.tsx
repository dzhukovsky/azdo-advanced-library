import { afterEach, describe, expect, mock, test } from 'bun:test';
import ReactDOM from 'react-dom';
import { act, Simulate } from 'react-dom/test-utils';
import { ObservableMatrixVariable } from '@/features/variable-groups/models';

const copyToClipboard = mock((_: string, onCopy?: () => void) => onCopy?.());
mock.module('azure-devops-ui/Clipboard', () => ({ copyToClipboard }));

const { ComparisonCard, MatrixGroupsContext, ValueCard } = await import(
  './MatrixCards'
);

const containers: HTMLElement[] = [];

const render = (element: React.ReactElement) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  containers.push(container);
  act(() => {
    ReactDOM.render(element, container);
  });
  return container;
};

const variable = (value: string, isSecret = false) =>
  new ObservableMatrixVariable(
    'Timeout',
    { 10: { value, isSecret } } as never,
    [10, 20],
  );

const copyButton = (container: HTMLElement, label: string) =>
  container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

afterEach(() => {
  for (const container of containers.splice(0)) {
    ReactDOM.unmountComponentAtNode(container);
    container.remove();
  }
  copyToClipboard.mockClear();
});

describe('ComparisonCard', () => {
  test('copies only the variable name', () => {
    const data = variable('30');
    const container = render(
      <MatrixGroupsContext.Provider
        value={[
          { id: 10, name: 'env.dev' },
          { id: 20, name: 'env.prod' },
        ]}
      >
        <ComparisonCard variable={data} />
      </MatrixGroupsContext.Provider>,
    );
    const button = copyButton(container, 'Copy name');
    if (!button) {
      throw new Error('copy button not rendered');
    }

    act(() => {
      Simulate.click(button);
    });

    expect(copyToClipboard.mock.calls[0]?.[0]).toBe('Timeout');
    expect(copyButton(container, 'Copied')).not.toBeNull();
  });
});

describe('ValueCard', () => {
  test('copies only the value, without the group name', () => {
    const data = variable('30');
    const container = render(
      <ValueCard groupName="env.dev" cell={data.values[10]} variable={data} />,
    );
    const button = copyButton(container, 'Copy value');
    if (!button) {
      throw new Error('copy button not rendered');
    }

    act(() => {
      Simulate.click(button);
    });

    expect(copyToClipboard.mock.calls[0]?.[0]).toBe('30');
  });

  test.each([
    ['an empty value', variable(''), 10],
    ['a secret value', variable('30', true), 10],
    ['a missing (NULL) value', variable('30'), 20],
  ])('offers no copy for %s', (_, data, groupId) => {
    const container = render(
      <ValueCard groupName="env" cell={data.values[groupId]} variable={data} />,
    );

    expect(copyButton(container, 'Copy value')).toBeNull();
  });
});
