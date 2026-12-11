import { Button } from 'azure-devops-ui/Button';
import { Card } from 'azure-devops-ui/Card';
import {
  type IReadonlyObservableArray,
  ObservableValue,
} from 'azure-devops-ui/Core/Observable';
import { type ITreeColumn, Tree } from 'azure-devops-ui/TreeEx';
import { css } from 'azure-devops-ui/Util';
import type { IFilter } from 'azure-devops-ui/Utilities/Filter';
import type {
  ITreeItem,
  ITreeItemProvider,
} from 'azure-devops-ui/Utilities/TreeItemProvider';
import { type RefObject, useMemo, useRef } from 'react';
import { unstable_batchedUpdates } from 'react-dom';
import type { ObservableMatrixVariable } from '@/features/variable-groups/models';
import { logoUrl } from '@/shared/assets/logo';
import { EmptyState } from '@/shared/components/EmptyState';
import { createActionColumn } from '@/shared/components/Tree/createActionColumn';
import { createExpandableActionColumn } from '@/shared/components/Tree/createExpandableActionColumn';
import { getRenderers } from '@/shared/components/Tree/createTreeColumns';
import { getLoadingProvider } from '@/shared/components/Tree/loadingProvider';
import { selectTreeRowInput } from '@/shared/components/Tree/selectTreeRowInput';
import type { TreeItemProviderProp } from '@/shared/components/Tree/treeProps';
import type { TreeRenderer, TypedData } from '@/shared/components/Tree/types';
import type { FilterFunc } from '@/shared/components/Tree/useFiltering';
import { useObservableFiltering } from '@/shared/components/Tree/useFiltering';
import { useRowRenderer } from '@/shared/components/Tree/useRowRenderer';
import { hasEqualValues } from './hasEqualValues';
import { MatrixCardProvider } from './MatrixCards';
import { folderRenderer, variableRenderer } from './renderers';

export type VariableGroupName = {
  id: number;
  name: string;
};

export type MatrixTreeProps = {
  items: IReadonlyObservableArray<ITreeItem<MatrixTreeItem>>;
  groupNames: VariableGroupName[];
  variables: IReadonlyObservableArray<ObservableMatrixVariable>;
  filter: IFilter;
  loading?: boolean;
  hideEqualValues?: boolean;
  addNewVariable: () => ObservableMatrixVariable;
  onToggleItem?: (data: MatrixTreeItem, expanded: boolean) => void;
};

export type MatrixVariableFolder = {
  folderName: string;
  // Lowercased '/'-joined ancestor chain — identity for collapse tracking.
  folderPath: string;
  variables: ObservableMatrixVariable[];
};

export type MatrixTreeItem =
  | TypedData<'folder', MatrixVariableFolder>
  | TypedData<'variable', ObservableMatrixVariable>;

export type MatrixTreeColumns = 'name' | 'value';

export type MatrixTreeRenderer = TreeRenderer<
  MatrixTreeColumns,
  MatrixTreeItem
>;

const renderers: MatrixTreeRenderer = {
  folder: folderRenderer,
  variable: variableRenderer,
};

export const createFilterFunc =
  (
    hideEqualValues: boolean,
    groupIds: readonly number[],
  ): FilterFunc<MatrixTreeItem> =>
  (item, filterText) => {
    if (!item) {
      return true;
    }

    switch (item.type) {
      case 'folder':
        return (
          (!filterText ||
            item.data.folderName?.toLocaleLowerCase().includes(filterText)) &&
          // A folder with no surviving children is only kept by its own name;
          // while hiding equal rows it must still hold something to show.
          (!hideEqualValues ||
            item.data.variables.some(
              (variable) => !hasEqualValues(variable, groupIds),
            ))
        );
      case 'variable':
        return (
          item.data.name.isNew ||
          ((!filterText || item.data.search(filterText)) &&
            (!hideEqualValues || !hasEqualValues(item.data, groupIds)))
        );
    }
  };

const MIN_COLUMN_WIDTH = 100;

export const resizeColumn = (
  widths: number[],
  index: number,
  width: number,
): number[] => {
  const [current = 0, ...right] = widths.slice(index);
  const total =
    current + right.reduce((sum, rightWidth) => sum + rightWidth, 0);
  const resized = Math.min(
    Math.max(width, Math.min(current, MIN_COLUMN_WIDTH)),
    Math.max(current, total - right.length * MIN_COLUMN_WIDTH),
  );
  return [
    ...widths.slice(0, index),
    resized,
    ...right.map(() => (total - resized) / right.length),
  ];
};

const useColumns = (
  groupNames: VariableGroupName[],
  itemProvider: ITreeItemProvider<MatrixTreeItem>,
  containerRef: RefObject<HTMLDivElement>,
) => {
  const columns = useMemo(() => {
    const onSize = (
      _event: MouseEvent | KeyboardEvent,
      index: number,
      width: number,
    ) => {
      const cells = containerRef.current?.querySelectorAll(
        'th[data-column-index]',
      );
      if (cells?.length !== columns.length) return;
      const widths = resizeColumn(
        Array.from(cells, (cell) => cell.getBoundingClientRect().width),
        index,
        width,
      );
      unstable_batchedUpdates(() => {
        widths.forEach((columnWidth, i) => {
          const column = columns[i];
          if (column) {
            (column.width as ObservableValue<number>).value = -columnWidth;
          }
        });
      });
    };

    const hasFolders = itemProvider.roots.some(
      (item) => item.data.type === 'folder',
    );

    const createNameColumn = hasFolders
      ? createExpandableActionColumn
      : createActionColumn;

    const columns: ITreeColumn<MatrixTreeItem>[] = [
      createNameColumn({
        id: 'name',
        name: 'Name',
        onSize: groupNames.length ? onSize : undefined,
        width: new ObservableValue(-20),
        className: css(!hasFolders && 'padding-left-12'),
        contentClassName: 'padding-vertical-0 padding-right-0',
        ...getRenderers('name', renderers, itemProvider),
      }),
      ...groupNames.map<ITreeColumn<MatrixTreeItem>>((groupName, index) =>
        createActionColumn({
          id: groupName.id.toString(),
          name: groupName.name,
          onSize: index < groupNames.length - 1 ? onSize : undefined,
          width: new ObservableValue(-15),
          ...getRenderers(
            'value',
            renderers,
            itemProvider,
            groupName.id.toString(),
            groupName.name,
          ),
        }),
      ),
    ];

    return columns;
  }, [groupNames, itemProvider, containerRef]);

  return { columns };
};

export const MatrixTree = ({
  items,
  groupNames,
  variables,
  filter,
  loading,
  hideEqualValues,
  addNewVariable,
  onToggleItem,
}: MatrixTreeProps) => {
  // A new identity re-runs the filter, which is how flipping the toggle takes
  // effect. Value edits deliberately do not: rows must not vanish from under
  // the caret mid-edit.
  const filterFunc = useMemo(
    () =>
      createFilterFunc(
        !!hideEqualValues,
        groupNames.map((group) => group.id),
      ),
    [hideEqualValues, groupNames],
  );

  const { filteredItems, isEmpty } = useObservableFiltering(
    items,
    filter,
    filterFunc,
  );
  const treeContainerRef = useRef<HTMLDivElement>(null);
  const { columns } = useColumns(groupNames, filteredItems, treeContainerRef);

  const renderRow = useRowRenderer(columns);
  const hasFilter = !!filter.getFilterItemValue<string>('keyword');
  return (
    (!loading && isEmpty && (
      <MatrixEmptyState
        hasFilter={hasFilter}
        hideEqualValues={!!hideEqualValues}
        onAdd={addNewVariable}
      />
    )) || (
      <div className="flex-column spacing-8" ref={treeContainerRef}>
        <Card
          className="flex-grow bolt-card-no-vertical-padding"
          contentProps={{ contentPadding: false }}
        >
          <MatrixCardProvider groups={groupNames} variables={variables}>
            <Tree<MatrixTreeItem>
              id={'variables-tree'}
              className="text-field-table-wrap"
              columns={columns}
              itemProvider={
                (loading
                  ? getLoadingProvider()
                  : filteredItems) as TreeItemProviderProp<MatrixTreeItem>
              }
              showLines={false}
              virtualize={false}
              renderRow={renderRow}
              onToggle={(_, item) => {
                if (item.underlyingItem.childItems?.length) {
                  const expanded = !item.underlyingItem.expanded;
                  filteredItems.toggle(item.underlyingItem);
                  onToggleItem?.(item.underlyingItem.data, expanded);
                }
              }}
            />
          </MatrixCardProvider>
        </Card>
        <div className="flex-row margin-vertical-16">
          <Button
            iconProps={{ iconName: 'Add' }}
            text="Add new variable"
            onClick={() => {
              const variable = addNewVariable();
              // Once React has flushed the rebuilt rows, find the new
              // variable's row by identity — its position depends on grouping
              // — and put the caret into its name field.
              window.requestAnimationFrame(() => {
                const rowIndex = filteredItems.value.findIndex(
                  (row) =>
                    row.underlyingItem.data.type === 'variable' &&
                    row.underlyingItem.data.data === variable,
                );
                selectTreeRowInput(treeContainerRef.current, rowIndex);
              });
            }}
          />
        </div>
      </div>
    )
  );
};

const MatrixEmptyState = ({
  hasFilter,
  hideEqualValues,
  onAdd,
}: {
  hasFilter: boolean;
  hideEqualValues: boolean;
  onAdd: () => void;
}) =>
  hideEqualValues && !hasFilter ? (
    <EmptyState
      iconName="DiffInline"
      primaryText="No differences"
      secondaryText="Every variable in this view holds the same value in every group."
    />
  ) : hasFilter ? (
    <EmptyState
      iconName="Search"
      primaryText="No matching variables"
      secondaryText="No variables in this view match your filter."
    />
  ) : (
    <EmptyState
      imagePath={logoUrl}
      primaryText="No variables in this view"
      secondaryText="Add a variable to compare its value across the groups in this view."
      action={{ text: 'Add variable', onClick: onAdd }}
    />
  );
