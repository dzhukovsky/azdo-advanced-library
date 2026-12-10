import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ObservableArray } from 'azure-devops-ui/Core/Observable';
import ReactDOM from 'react-dom';
import { act, Simulate } from 'react-dom/test-utils';
import { ObservableMatrixVariable } from '@/features/variable-groups/models';

const storage = { expanded: false, failSave: false };
const saveMacroExpansion = mock(async (expanded: boolean) => {
  if (storage.failSave) {
    throw new Error('save failed');
  }
  storage.expanded = expanded;
  return expanded;
});

mock.module('./macroExpansionStorage', () => ({
  getMacroExpansion: async () => storage.expanded,
  saveMacroExpansion,
}));

const { ComparisonCard, MatrixCardProvider, ValueCard } = await import(
  './MatrixCards'
);

const GROUPS = [
  { id: 10, name: 'env.dev' },
  { id: 20, name: 'env.prod' },
];

const variable = (
  name: string,
  values: Record<number, string>,
  isSecret = false,
) =>
  new ObservableMatrixVariable(
    name,
    Object.fromEntries(
      Object.entries(values).map(([id, value]) => [id, { value, isSecret }]),
    ) as never,
    [10, 20],
  );

const fixture = () => {
  const url = variable('Url', {
    10: 'https://$(host)/$(Path)',
    20: 'https://$(Host)',
  });
  const plain = variable('Plain', { 10: 'no refs' });
  const secret = variable('Secret', { 10: '$(Host)' }, true);
  const partial = variable('Partial', { 10: '$(Host)' });
  const variables = [
    url,
    plain,
    secret,
    partial,
    variable('Host', { 10: 'dev-api', 20: 'prod-api' }),
    variable('Path', { 10: '$(Version)/items' }),
    variable('Version', { 10: 'v1' }),
  ];
  return { url, plain, secret, partial, variables };
};

const containers: HTMLElement[] = [];
let queryClient: QueryClient;

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const render = async (
  variables: ObservableMatrixVariable[],
  element: React.ReactElement,
) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  containers.push(container);
  act(() => {
    ReactDOM.render(
      <QueryClientProvider client={queryClient}>
        <MatrixCardProvider
          groups={GROUPS}
          variables={new ObservableArray(variables)}
        >
          {element}
        </MatrixCardProvider>
      </QueryClientProvider>,
      container,
    );
  });
  await settle();
  return container;
};

const toggle = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>(
    'button[aria-label="Expand variables"]',
  );

const flip = async (container: HTMLElement) => {
  const button = toggle(container);
  if (!button) {
    throw new Error('toggle not rendered');
  }
  act(() => {
    Simulate.click(button);
  });
  await settle();
};

beforeEach(() => {
  storage.expanded = false;
  storage.failSave = false;
  saveMacroExpansion.mockClear();
  queryClient = new QueryClient({
    logger: { log: () => {}, warn: () => {}, error: () => {} },
    defaultOptions: { queries: { retry: false } },
  });
});

afterEach(() => {
  for (const container of containers.splice(0)) {
    ReactDOM.unmountComponentAtNode(container);
    container.remove();
  }
  queryClient.clear();
});

describe('ValueCard', () => {
  test('shows the raw value until expansion is switched on', async () => {
    const { url, variables } = fixture();
    const container = await render(
      variables,
      <ValueCard groupName="env.dev" groupId={10} variable={url} />,
    );

    expect(container.querySelector('.matrix-card-value')?.textContent).toBe(
      'https://$(host)/$(Path)',
    );
    expect(
      [...container.querySelectorAll('.matrix-macro-depth-0')].map(
        (pill) => pill.textContent,
      ),
    ).toEqual(['$(host)', '$(Path)']);
    expect(toggle(container)?.getAttribute('aria-pressed')).toBe('false');
  });

  test('expands references recursively, colouring each nesting level', async () => {
    const { url, variables } = fixture();
    const container = await render(
      variables,
      <ValueCard groupName="env.dev" groupId={10} variable={url} />,
    );

    await flip(container);

    expect(toggle(container)?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.matrix-card-value')?.textContent).toBe(
      'https://dev-api/v1/items',
    );
    const outer = [...container.querySelectorAll('.matrix-macro-depth-0')];
    expect(outer.map((span) => span.getAttribute('data-reference'))).toEqual([
      '$(host)',
      '$(Path)',
    ]);
    const inner = container.querySelector(
      '.matrix-macro-depth-0 > .matrix-macro-depth-1',
    );
    expect(inner?.getAttribute('data-reference')).toBe('$(Version)');
    expect(inner?.textContent).toBe('v1');
  });

  test('names only the innermost reference under the pointer', async () => {
    const { url, variables } = fixture();
    const container = await render(
      variables,
      <ValueCard groupName="env.dev" groupId={10} variable={url} />,
    );
    await flip(container);
    const tooltip = () =>
      document.querySelector('.matrix-macro-tooltip')?.textContent;
    const [, path] = container.querySelectorAll('.matrix-macro-depth-0');
    const version = container.querySelector('.matrix-macro-depth-1');
    const value = container.querySelector('.matrix-card-value');
    if (!path || !version || !value) {
      throw new Error('references not rendered');
    }

    act(() => {
      Simulate.mouseOver(version);
    });
    expect(tooltip()).toBe('$(Version)');

    act(() => {
      Simulate.mouseOver(path);
    });
    expect(tooltip()).toBe('$(Path)');

    act(() => {
      Simulate.mouseOver(value);
    });
    expect(tooltip()).toBeUndefined();
  });

  test('substitutes a secret as a masked pill without revealing its value', async () => {
    const data = fixture();
    const token = variable('Token', { 10: 'Bearer $(Secret)' });
    const container = await render(
      [...data.variables, token],
      <ValueCard groupName="env.dev" groupId={10} variable={token} />,
    );

    await flip(container);

    expect(container.querySelector('.matrix-card-value')?.textContent).toBe(
      'Bearer ******',
    );
    const pill = container.querySelector('.matrix-macro-depth-0');
    expect(pill?.getAttribute('data-reference')).toBe('$(Secret)');
    expect(pill?.textContent).toBe('******');
  });

  test('keeps an undefined reference as a pill saying it is not defined', async () => {
    const data = fixture();
    const link = variable('Link', { 10: 'go $(Nowhere)' });
    const container = await render(
      [...data.variables, link],
      <ValueCard groupName="env.dev" groupId={10} variable={link} />,
    );

    await flip(container);

    const pill = container.querySelector('.matrix-macro-depth-0');
    expect(pill?.textContent).toBe('$(Nowhere)');
    expect(pill?.getAttribute('data-reference')).toBe(
      'Not defined in this group: $(Nowhere)',
    );
  });

  test.each([
    ['a value without references', 'plain', 10],
    ['a secret value', 'secret', 10],
    ['a missing (NULL) value', 'partial', 20],
  ] as const)('offers no toggle for %s', async (_, key, groupId) => {
    const data = fixture();
    const container = await render(
      data.variables,
      <ValueCard groupName="env" groupId={groupId} variable={data[key]} />,
    );

    expect(toggle(container)).toBeNull();
  });

  test('has no copy button', async () => {
    const { url, variables } = fixture();
    const container = await render(
      variables,
      <ValueCard groupName="env.dev" groupId={10} variable={url} />,
    );

    expect(container.querySelector('button[aria-label^="Copy"]')).toBeNull();
  });
});

describe('ComparisonCard', () => {
  test('expands each group with values from that same group', async () => {
    const { url, variables } = fixture();
    const container = await render(
      variables,
      <ComparisonCard variable={url} />,
    );

    await flip(container);

    expect(
      [...container.querySelectorAll('.matrix-card-value')].map(
        (cell) => cell.textContent,
      ),
    ).toEqual(['https://dev-api/v1/items', 'https://prod-api']);
  });

  test('offers no toggle when no group has references', async () => {
    const { plain, variables } = fixture();
    const container = await render(
      variables,
      <ComparisonCard variable={plain} />,
    );

    expect(toggle(container)).toBeNull();
  });

  test('the toggle state is shared between cards', async () => {
    const { url, variables } = fixture();
    const comparison = await render(
      variables,
      <ComparisonCard variable={url} />,
    );
    const value = await render(
      variables,
      <ValueCard groupName="env.prod" groupId={20} variable={url} />,
    );

    await flip(comparison);

    expect(value.querySelector('.matrix-card-value')?.textContent).toBe(
      'https://prod-api',
    );
  });
});

describe('expansion setting', () => {
  test('starts from the saved user setting', async () => {
    storage.expanded = true;
    const { url, variables } = fixture();
    const container = await render(
      variables,
      <ValueCard groupName="env.dev" groupId={10} variable={url} />,
    );

    expect(toggle(container)?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.matrix-card-value')?.textContent).toBe(
      'https://dev-api/v1/items',
    );
  });

  test('saves the setting when toggled', async () => {
    const { url, variables } = fixture();
    const container = await render(
      variables,
      <ValueCard groupName="env.dev" groupId={10} variable={url} />,
    );

    await flip(container);

    expect(saveMacroExpansion).toHaveBeenCalledTimes(1);
    expect(saveMacroExpansion.mock.calls[0]?.[0]).toBe(true);
  });

  test('reverts the toggle when saving fails', async () => {
    storage.failSave = true;
    const { url, variables } = fixture();
    const container = await render(
      variables,
      <ValueCard groupName="env.dev" groupId={10} variable={url} />,
    );

    await flip(container);

    expect(toggle(container)?.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('.matrix-card-value')?.textContent).toBe(
      'https://$(host)/$(Path)',
    );
  });
});
